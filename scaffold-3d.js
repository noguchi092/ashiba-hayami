// Read-only schematic 3D viewer. No backend or upload.
export async function openScaffold3D(model) {
  const dialog=document.createElement("dialog");
  dialog.className="scaffold-3d-dialog";
  dialog.setAttribute("aria-label","足場3D表示");
  dialog.innerHTML='<div class="s3d-head"><strong>足場 3D表示（概略）</strong><button type="button" data-close>閉じる ×</button></div><div class="s3d-tools"><button type="button" data-fit>全体表示</button><button type="button" data-plus aria-label="拡大">＋</button><button type="button" data-minus aria-label="縮小">−</button><label><input type="checkbox" data-decks checked>布板</label><label><input type="checkbox" data-rails checked>手すり</label><label><input type="checkbox" data-stairs checked>階段</label></div><div class="s3d-view"><p role="status">3D描画を準備しています…</p></div><div class="s3d-note">ドラッグ：回転／右ドラッグ：移動／ホイール・ピンチ：拡大縮小。支柱継ぎ位置・根がらみ・階段の形状は概略表示です。施工・安全性の判定には使用できません。</div>';
  const style=document.createElement("style");
  style.textContent='.scaffold-3d-dialog{width:min(1100px,96vw);max-width:96vw;height:min(800px,92dvh);max-height:92dvh;padding:0;border:1px solid #cbd5e1;border-radius:12px;color:#172b44;background:#fff;box-sizing:border-box;overflow:hidden}.scaffold-3d-dialog[open]{display:flex;flex-direction:column}.scaffold-3d-dialog::backdrop{background:#14253c99}.s3d-head,.s3d-tools{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:10px 14px;border-bottom:1px solid #dce3eb}.s3d-head{justify-content:space-between}.s3d-tools button,.s3d-head button{border:1px solid #cbd5e1;border-radius:6px;padding:7px 11px;background:white;color:#173b61;cursor:pointer;font:inherit}.s3d-tools label{display:flex;align-items:center;gap:4px;font-size:13px}.s3d-view{flex:1;min-height:0;position:relative;background:#eef3f8;overflow:hidden}.s3d-view canvas{display:block;width:100%;height:100%;touch-action:none;cursor:grab}.s3d-view p{padding:20px}.s3d-note{font-size:12px;padding:9px 14px;line-height:1.5;color:#475569}';
  dialog.append(style);document.body.append(dialog);
  const find=s=>dialog.querySelector(s),host=find(".s3d-view");
  let renderer,scene,observer,closed=false;
  const close=()=>{closed=true;observer?.disconnect();if(scene){const geometries=new Set(),materials=new Set();scene.traverse(o=>{if(o.geometry)geometries.add(o.geometry);if(o.material)materials.add(o.material);if(o.isInstancedMesh)o.dispose()});geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose())}renderer?.dispose();renderer?.forceContextLoss();dialog.remove()};
  dialog.addEventListener("close",close,{once:true});
  find("[data-close]").onclick=()=>dialog.close();
  dialog.showModal();
  if(!model.blocks.length){host.querySelector("p").textContent="平面図に足場を配置してから3D表示してください。";return}
  try{
    const T=await import("https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js");
    if(closed)return;
    renderer=new T.WebGLRenderer({antialias:true});
    renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));
    renderer.setClearColor(0xeef3f8);
    scene=new T.Scene();
    const camera=new T.PerspectiveCamera(42,1,.01,10000);
    scene.add(new T.HemisphereLight(0xffffff,0x73869d,2.3));
    const sun=new T.DirectionalLight(0xffffff,2.5);sun.position.set(8,15,10);scene.add(sun);
    const ox=Math.min(...model.blocks.map(b=>b.x)),oz=Math.min(...model.blocks.map(b=>b.z)),oy=Math.min(...model.blocks.map(b=>b.base));
    const point=(x,y,z)=>new T.Vector3((x-ox)/1000,(y-oy)/1000,(z-oz)/1000);
    const groups={posts:new T.Group(),structure:new T.Group(),decks:new T.Group(),rails:new T.Group(),stairs:new T.Group()};
    Object.values(groups).forEach(g=>scene.add(g));
    // Batch primitive transforms by category, shape and colour.
    const batches=new Map(),boxGeo=new T.BoxGeometry(1,1,1),tubeGeo=new T.CylinderGeometry(1,1,1,10),up=new T.Vector3(0,1,0);
    const add=(group,shape,color,pos,scale,rotation=new T.Quaternion())=>{
      const key=[group,shape,color].join(":");
      if(!batches.has(key))batches.set(key,{group,shape,color,matrices:[]});
      batches.get(key).matrices.push(new T.Matrix4().compose(pos,rotation,scale));
    };
    const tube=(group,color,a,b,r=.024)=>{
      const delta=b.clone().sub(a),len=delta.length();if(len<.0001)return;
      add(group,"tube",color,a.clone().add(b).multiplyScalar(.5),new T.Vector3(r,len,r),new T.Quaternion().setFromUnitVectors(up,delta.normalize()));
    };
    const box=(group,color,x,y,z,w,h,d)=>add(group,"box",color,point(x,y,z),new T.Vector3(w/1000,h/1000,d/1000));
    const steel=0x788da0,rail=0x3872a3,advance=0xe3a044,deck=0xb3c3d0,brace=0x587f93;
    model.posts.forEach(p=>{
      const {x,z,base,top}=p,range=Math.max(0,top-base),jack=Math.min(range,Math.max(0,p.jack||0));
      box("posts",0x475569,x,base+10,z,150,20,150);
      tube("posts",0x64748b,point(x,base,z),point(x,base+jack,z),.021);
      const total=p.parts.reduce((s,v)=>s+v.size,0),available=range-jack;
      let y=base+jack;
      if(!total){tube("posts",0xd97706,point(x,y,z),point(x,top,z));return}
      p.parts.forEach((part,i)=>{
        // Use the planned top level, as in the existing section view. Joint positions are proportional.
        const end=y+available*part.size/total;
        tube("posts",i%2?0x899eaf:steel,point(x,y,z),point(x,end,z));
        if(i>0)tube("posts",0x465d71,point(x,y-25,z),point(x,y+25,z),.036);
        y=end;
      });
    });
    const edgeTube=(group,color,e,y)=>tube(group,color,point(e.x1,y,e.z1),point(e.x2,y,e.z2));
    model.roots.forEach(e=>edgeTube("structure",steel,e,e.base+150));
    model.layers.forEach(layer=>{
      layer.edges.forEach(e=>{
        edgeTube("structure",steel,e,layer.level-40);
        if(e.kind==="end"&&e.coverage===1&&e.protection!=="none"){
          edgeTube("rails",rail,e,layer.level+450);edgeTube("rails",rail,e,layer.level+900);
        }
      });
    });
    model.blocks.forEach(b=>{
      const local=(u,y,v)=>b.rotation===90?point(b.x+b.width-v,y,b.z+u):point(b.x+u,y,b.z+v);
      const localBox=(group,color,u,y,v,length,height,width)=>b.rotation===90?box(group,color,b.x+b.width-v,y,b.z+u,width,height,length):box(group,color,b.x+u,y,b.z+v,length,height,width);
      const lanes=b.width<=610?[490]:b.width<=914?[490,240]:[490,490];
      const start=(b.width-lanes.reduce((s,v)=>s+v,0))/2;
      b.floors.forEach((level,i)=>{
        let v=start;const opening=b.hasStair&&i<b.floors.length-1;
        lanes.forEach((w,j)=>{
          if(!(opening&&j===0&&w===490))localBox("decks",deck,b.span/2,level-16,v+w/2,b.span-35,32,w-8);
          v+=w;
        });
        [[0,b.outerProtection],[b.width,b.innerProtection]].forEach(([v,type])=>{
          if(type==="none")return;
          if(type==="brace"){tube("rails",brace,local(0,level,v),local(b.span,level+900,v));return}
          const c=type==="advance"?advance:rail;
          [450,900].forEach(h=>tube("rails",c,local(0,level+h,v),local(b.span,level+h,v)));
          if(type==="advance"){tube("rails",c,local(0,level+450,v),local(b.span,level+900,v),.018);tube("rails",c,local(0,level+900,v),local(b.span,level+450,v),.018)}
        });
        if(opening){
          const upper=b.floors[i+1],lo=120,hi=b.span-120;
          [start+40,start+450].forEach(v=>tube("stairs",0x566e83,local(lo,level,v),local(hi,upper,v),.027));
          for(let j=0;j<10;j++){const t=(j+.5)/10;localBox("stairs",deck,lo+(hi-lo)*t,level+(upper-level)*t,start+245,130,28,410)}
          tube("stairs",advance,local(lo,level+850,start+450),local(hi,upper+850,start+450),.02);
        }
      });
    });
    batches.forEach(({group,shape,color,matrices})=>{
      const mesh=new T.InstancedMesh(shape==="box"?boxGeo:tubeGeo,new T.MeshStandardMaterial({color,roughness:.76,metalness:.12}),matrices.length);
      matrices.forEach((m,i)=>mesh.setMatrixAt(i,m));mesh.instanceMatrix.needsUpdate=true;mesh.computeBoundingSphere();groups[group].add(mesh);
    });
    const bounds=new T.Box3();Object.values(groups).forEach(g=>bounds.expandByObject(g));
    if(bounds.isEmpty())throw new Error("表示対象がありません");
    const center=bounds.getCenter(new T.Vector3()),size=bounds.getSize(new T.Vector3()),radius=Math.max(1,size.length()/2);
    const gridSize=Math.max(2,Math.ceil(Math.max(size.x,size.z)*1.25));
    const grid=new T.GridHelper(gridSize,Math.min(80,Math.max(2,Math.round(gridSize))),0x98aabd,0xcbd5e1);grid.position.set(center.x,-.025,center.z);scene.add(grid);
    host.replaceChildren(renderer.domElement);
    let theta=.8,phi=1.05,distance=radius*3.5,target=center.clone(),fitDistance=distance;
    const draw=()=>{
      camera.position.set(target.x+distance*Math.sin(phi)*Math.sin(theta),target.y+distance*Math.cos(phi),target.z+distance*Math.sin(phi)*Math.cos(theta));
      camera.near=Math.max(.001,distance/10000);camera.far=Math.max(100,distance+radius*10);camera.updateProjectionMatrix();camera.lookAt(target);renderer.render(scene,camera);
    };
    const zoom=f=>{distance=T.MathUtils.clamp(distance*f,Math.max(.08,radius*.015),radius*100);draw()};
    const resize=()=>{const w=Math.max(1,host.clientWidth),h=Math.max(1,host.clientHeight);renderer.setSize(w,h,false);camera.aspect=w/h;fitDistance=radius/Math.sin(Math.min(.36,Math.atan(Math.tan(.3665)*camera.aspect)))*1.15;draw()};
    const fit=()=>{target.copy(center);theta=.8;phi=1.05;distance=fitDistance;draw()};
    observer=new ResizeObserver(resize);observer.observe(host);resize();fit();
    const c=renderer.domElement,pointers=new Map();
    let lastPinch=0;
    c.addEventListener("contextmenu",e=>e.preventDefault());
    c.addEventListener("pointerdown",e=>{c.setPointerCapture(e.pointerId);pointers.set(e.pointerId,{x:e.clientX,y:e.clientY,pan:e.button===2||e.shiftKey});lastPinch=0});
    c.addEventListener("pointermove",e=>{
      const old=pointers.get(e.pointerId);if(!old)return;
      const dx=e.clientX-old.x,dy=e.clientY-old.y;pointers.set(e.pointerId,{...old,x:e.clientX,y:e.clientY});
      if(pointers.size===2){const [a,b]=pointers.values(),n=Math.hypot(a.x-b.x,a.y-b.y);if(lastPinch>0&&n>0)zoom(lastPinch/n);lastPinch=n;return}
      if(pointers.size!==1)return;
      if(old.pan){camera.updateMatrixWorld();const right=new T.Vector3().setFromMatrixColumn(camera.matrixWorld,0),vertical=new T.Vector3().setFromMatrixColumn(camera.matrixWorld,1),factor=2*distance*Math.tan(.3665)/Math.max(1,host.clientHeight);target.addScaledVector(right,-dx*factor).addScaledVector(vertical,dy*factor)}
      else{theta-=dx*.008;phi=T.MathUtils.clamp(phi-dy*.008,.04,Math.PI-.04)}
      draw();
    });
    const end=e=>{pointers.delete(e.pointerId);lastPinch=0};
    ["pointerup","pointercancel","lostpointercapture"].forEach(n=>c.addEventListener(n,end));
    c.addEventListener("wheel",e=>{e.preventDefault();zoom(Math.exp(e.deltaY*.001))},{passive:false});
    find("[data-fit]").onclick=fit;find("[data-plus]").onclick=()=>zoom(.8);find("[data-minus]").onclick=()=>zoom(1.25);
    ["decks","rails","stairs"].forEach(k=>find("[data-"+k+"]").onchange=e=>{groups[k].visible=e.target.checked;draw()});
    if(model.posts.some(p=>!p.parts.length))dialog.querySelector(".s3d-note").append(" オレンジ色の支柱は割付要確認です。");
  }catch(error){
    if(closed)return;
    console.error("Scaffold 3D:",error);
    const message=document.createElement("p");message.textContent="3D表示を開始できませんでした。通信環境またはWebGL対応をご確認ください。平面図・数量拾いは引き続き利用できます。";host.replaceChildren(message);
  }
}

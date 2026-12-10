import * as THREE from './vendor/three.module.js';

const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)], canvas=$('#scene');
const renderer=new THREE.WebGLRenderer({canvas,antialias:true});renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
const scene=new THREE.Scene(), camera=new THREE.OrthographicCamera(-30,30,20,-20,.1,300), clock3=new THREE.Clock();
scene.fog=new THREE.FogExp2('#69705b',.0085);
let faction='nato',mapMode='desert',started=false,paused=false,gameOver=false,buildMode=null,resources=720,clock=0,selected=[],entities=[],structures=[],projectiles=[],terrainObjects=[],fx=[];
let cameraTarget=new THREE.Vector3(0,0,8),cameraYaw=0,dragStart=null,dragMoved=false,toastTimer,touchPan=null;
const touchPoints=new Map();
function touchCenter(){const points=[...touchPoints.values()];return points.length<2?null:{x:(points[0].x+points[1].x)/2,y:(points[0].y+points[1].y)/2}}
const keys={},ray=new THREE.Raycaster(),pointer=new THREE.Vector2(),ground=new THREE.Plane(new THREE.Vector3(0,1,0),0);
const colors={nato:'#879c66',middleeast:'#d1ad70',rebels:'#bd6d4d',enemy:'#9b5948',neutral:'#777a68'};

scene.add(new THREE.HemisphereLight('#cfd4b8','#37412f',2));
const sun=new THREE.DirectionalLight('#ffe1ad',2.4);sun.position.set(-35,55,-20);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);sun.shadow.camera.left=sun.shadow.camera.bottom=-55;sun.shadow.camera.right=sun.shadow.camera.top=55;scene.add(sun);

const mat=(c,rough=.8)=>new THREE.MeshStandardMaterial({color:c,roughness:rough});
function box(w,h,d,c,x=0,y=h/2,z=0){const o=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat(c));o.position.set(x,y,z);o.castShadow=o.receiveShadow=true;return o}
function cyl(r,h,c,segments=12){const o=new THREE.Mesh(new THREE.CylinderGeometry(r,r,h,segments),mat(c));o.castShadow=o.receiveShadow=true;return o}

function makeTerrain(){
  terrainObjects.forEach(o=>scene.remove(o));terrainObjects=[];entities=[];structures=[];projectiles=[];
  const pal=mapMode==='desert'?['#8e8463','#776f53','#aaa180']:mapMode==='coast'?['#777c61','#5d715d','#8d9271']:['#596348','#46523c','#68704c'];
  scene.background=new THREE.Color(mapMode==='coast'?'#9fa99a':mapMode==='jungle'?'#66705a':'#9a9274');scene.fog.color.copy(scene.background);
  const geo=new THREE.PlaneGeometry(120,120,48,48),pos=geo.attributes.position;
  for(let i=0;i<pos.count;i++){const x=pos.getX(i),y=pos.getY(i);pos.setZ(i,(Math.sin(x*.12)*Math.cos(y*.1)*.8+Math.sin(x*.35+y*.22)*.22))}geo.computeVertexNormals();
  const land=new THREE.Mesh(geo,mat(pal[0])),landObj=land;land.rotation.x=-Math.PI/2;land.receiveShadow=true;scene.add(land);terrainObjects.push(land);
  for(let i=0;i<(mapMode==='jungle'?190:95);i++){const x=(Math.random()-.5)*108,z=(Math.random()-.5)*108;if(Math.hypot(x,z)<10)continue;let o;
    if(mapMode==='jungle'){o=new THREE.Group();const trunk=cyl(.18,2.3,'#4c4431');trunk.position.y=1.15;const crown=new THREE.Mesh(new THREE.SphereGeometry(1.1,7,5),mat('#3f5537'));crown.position.y=2.5;crown.castShadow=true;o.add(trunk,crown)}
    else if(mapMode==='coast'&&i%5===0){o=new THREE.Group();o.add(box(.35,1.4,.35,'#74694d',0,.7,0));const crown=new THREE.Mesh(new THREE.ConeGeometry(.9,2.2,7),mat('#5a6c4e'));crown.position.y=2;o.add(crown)}
    else{o=cyl(.18,.7,mapMode==='desert'?'#686146':'#59614a',6)}o.position.set(x,0,z);o.scale.setScalar(.7+Math.random*.9);scene.add(o);terrainObjects.push(o)}
  // road and trenches
  const road=new THREE.Mesh(new THREE.PlaneGeometry(9,118),mat(mapMode==='coast'?'#787766':'#81765b'));road.rotation.x=-Math.PI/2;road.position.y=.035;road.receiveShadow=true;scene.add(road);terrainObjects.push(road);
  for(let i=0;i<4;i++){const trench=new THREE.Group();trench.add(box(7,.12,.45,'#665e48',0,.05,0));trench.position.set(i%2?-25:25,.03,22+i*9);trench.rotation.y=(i%2?-.15:.15);scene.add(trench);terrainObjects.push(trench)}
}

function makeInfantry(owner,type='rifleman'){const g=new THREE.Group();const soldier=new THREE.Group();const uni=owner==='ally'?colors[faction]:owner==='enemy'?colors.enemy:'#777b64';const legs=[];
  const torso=box(.48,.75,.28,uni,0,.95,0);soldier.add(torso);const head=cyl(.16,.24,'#b49a78',8);head.position.y=1.48;soldier.add(head);
  for(const side of [-1,1]){const leg=box(.16,.62,.18,'#3f4638',side*.16,.38,0);soldier.add(leg);legs.push(leg)}
  const gun=box(.1,.1,1.1,'#20251e',.32,1.02,.32);soldier.add(gun);g.add(soldier);
  g.rotation.y=Math.random()*6;scene.add(g);const e={id:crypto.randomUUID(),group:g,x:0,z:0,kind:'infantry',type,owner,hp:type==='medic'?72:90,maxHp:type==='medic'?72:90,damage:type==='medic'?8:15,range:12,speed:4.2,attackCooldown:Math.random(),target:null,order:null,downed:false,dead:false,soldiers:[{group:soldier,head,legs}]};e.soldiers[0].legs=legs;return e}
function makeVehicle(owner,type='APC'){const g=new THREE.Group();const color=owner==='ally'?colors[faction]:owner==='enemy'?colors.enemy:'#777b64';g.add(box(2.8,1.05,1.55,color,0,.75,0));g.add(box(1.25,.75,1.45,'#4f5547',-.25,1.55,0));for(const x of [-.9,.9])for(const z of [-.78,.78]){const w=cyl(.38,.22,'#20231d',12);w.rotation.x=Math.PI/2;w.position.set(x,.38,z);g.add(w)}scene.add(g);return{id:crypto.randomUUID(),group:g,x:0,z:0,kind:'vehicle',type,owner,hp:type==='heavy'?260:150,maxHp:type==='heavy'?260:150,damage:type==='heavy'?28:18,range:type==='heavy'?16:12,speed:type==='heavy'?2.5:4.8,attackCooldown:Math.random(),target:null,order:null,downed:false,dead:false,soldiers:[]}}
function makeAir(owner,type='helicopter'){const g=new THREE.Group();g.add(box(2.2,.55,1.1,owner==='ally'?colors[faction]:colors.enemy,0,.3,0));const rotor=new THREE.Mesh(new THREE.BoxGeometry(5,.05,.08),mat('#20251f'));rotor.position.y=1;g.add(rotor);g.userData.rotor=rotor;scene.add(g);return{id:crypto.randomUUID(),group:g,x:0,z:0,kind:'air',type,owner,hp:type==='drone'?45:130,maxHp:type==='drone'?45:130,damage:type==='drone'?35:24,range:18,speed:type==='drone'?7:5.5,attackCooldown:Math.random(),target:null,order:null,downed:false,dead:false,soldiers:[]}}

function setEntityPos(e,x,z){e.x=x;e.z=z;e.group.position.set(x,e.kind==='air'?3.5:0,z)}
function spawnAllied(){const xBase=-32,zBase=18;
  for(let i=0;i<7;i++){const e=makeInfantry('ally',i===0?'medic':i===6?'marksman':'rifleman');setEntityPos(e,xBase+(i%4)*1.6,zBase+Math.floor(i/4)*1.6);entities.push(e)}
  const v=makeVehicle('ally',faction==='rebels'?'stolen APC':'APC');setEntityPos(v,-28,25);entities.push(v);
  const h=makeAir('ally','helicopter');setEntityPos(h,-37,12);entities.push(h);
  if(faction==='rebels'){for(let i=0;i<3;i++){const r=makeInfantry('ally','irregular');setEntityPos(r,-25+i*1.5,31);entities.push(r)}}
}
function spawnEnemies(){for(let i=0;i<8;i++){const e=makeInfantry('enemy',i===7?'heavy':'rifleman');setEntityPos(e,25+(i%4)*2,(-18+Math.floor(i/4)*2));entities.push(e)}
  for(let i=0;i<3;i++){const v=makeVehicle('enemy',i===2?'heavy':'light');setEntityPos(v,34+i*4,8);entities.push(v)}
  const relay=makeStructure('relay',0,0,'neutral');structures.push(relay);
}

function makeStructure(type,x,z,owner='ally'){const g=new THREE.Group(),c=owner==='ally'?colors[faction]:owner==='enemy'?colors.enemy:'#777c65';
  if(type==='relay'){g.add(box(5,.55,5,'#77725b',0,.28,0));const mast=cyl(.12,5,'#5d6252',8);mast.position.y=2.8;g.add(mast);const flag=box(1.5,.8,.08,c,1.1,4.7,0);flag.userData.flag=true;g.add(flag)}
  else if(type==='helipad'){g.add(new THREE.Mesh(new THREE.CylinderGeometry(3.2,.3,.2,20),mat('#4b5043')));g.children[0].position.y=.1}
  else if(type==='repair'){g.add(box(4,.8,3,c,0,.4,0));g.add(box(.25,2,.25,'#b49f63',-1.2,1.3,0));g.add(box(.25,2,.25,'#b49f63',1.2,1.3,0))}
  else if(type==='tower'){g.add(box(1.2,4,1.2,c,0,2,0));g.add(box(2.3,.6,2.3,'#4d5144',0,4.2,0))}
  else if(type==='fob'||type==='sandbag'){g.add(box(type==='fob'?6:4,1.1,type==='fob'?4:1,c,0,.55,0))}
  g.position.set(x,0,z);g.traverse(o=>{if(o.isMesh)o.castShadow=o.receiveShadow=true});scene.add(g);const s={type,x,z,owner,group:g,hp:300,range:type==='tower'?18:type==='repair'?5:0,attackCooldown:0,capture:0};if(type==='repair'||type==='helipad'||type==='tower'||type==='fob')structures.push(s);return s}

const groundPlane=new THREE.Plane(new THREE.Vector3(0,1,0),0);
function worldAt(cx,cy){pointer.x=cx/innerWidth*2-1;pointer.y=-(cy/innerHeight)*2+1;ray.setFromCamera(pointer,camera);const p=new THREE.Vector3();return ray.ray.intersectPlane(groundPlane,p)?p:null}
function entityAt(p){if(!p)return null;let found=null,best=2.2;for(const e of entities){if(e.dead||!e.group.visible)continue;const d=Math.hypot(e.x-p.x,e.z-p.z),r=e.kind==='vehicle'?2:e.kind==='air'?1.5:1;if(d<Math.max(r,best)){best=d;found=e}}return found}
function selectAt(p,shift=false){const e=entityAt(p);if(!shift)selected=[];if(e&&e.owner==='ally'&&!e.downed&&!selected.includes(e))selected.push(e);else if(e&&e.downed)showToast('DOWNED TROOPER // MEDIC REQUIRED');updateSelectionUI()}
function issueOrder(p){if(buildMode){startBuildAt(p.x,p.z);return}if(!p||!selected.length)return;const target=entityAt(p);if(target&&target.owner==='enemy'){selected.forEach(e=>e.target=target);showToast('ENGAGE HOSTILE TARGET');return}
  if(target&&target.owner==='neutral'&&faction==='rebels'){selected.forEach(e=>{if(e.kind==='infantry'){e.target=target;target.owner='ally';target.kind='vehicle';showToast('VEHICLE SECURED // STOLEN ASSET');refreshUI()}});return}
  selected.forEach((e,i)=>{e.target=null;e.order={x:p.x+(selected.length>1?(i%3-1)*1.3:0),z:p.z+(selected.length>1?(Math.floor(i/3)-.5)*1.3:0)}})
}
canvas.addEventListener('contextmenu',e=>e.preventDefault());canvas.addEventListener('pointerdown',e=>{if(!started||paused||gameOver)return;if(e.pointerType==='touch'){touchPoints.set(e.pointerId,{x:e.clientX,y:e.clientY});if(touchPoints.size>=2){touchPan=touchCenter();dragStart=null;$('#selection-box').style.display='none';return}}if(e.button===2){issueOrder(worldAt(e.clientX,e.clientY));return}if(e.button!==0)return;dragStart={x:e.clientX,y:e.clientY,world:worldAt(e.clientX,e.clientY),shift:e.shiftKey,pointerType:e.pointerType};dragMoved=false;});
window.addEventListener('pointermove',e=>{if(e.pointerType==='touch'&&touchPoints.has(e.pointerId)){touchPoints.set(e.pointerId,{x:e.clientX,y:e.clientY});if(touchPan&&touchPoints.size>=2){const center=touchCenter(),dx=center.x-touchPan.x,dy=center.y-touchPan.y;cameraTarget.x-=dx*.055;cameraTarget.z-=dy*.055;touchPan=center;return}}if(dragStart){const dx=e.clientX-dragStart.x,dy=e.clientY-dragStart.y;if(Math.abs(dx)+Math.abs(dy)>7)dragMoved=true;if(dragMoved){const b=$('#selection-box');b.style.cssText=`display:block;left:${Math.min(e.clientX,dragStart.x)}px;top:${Math.min(e.clientY,dragStart.y)}px;width:${Math.abs(dx)}px;height:${Math.abs(dy)}px`}}else if(e.pointerType!=='touch'){if(e.clientX<20)cameraTarget.x-=.45;else if(e.clientX>innerWidth-20)cameraTarget.x+=.45;if(e.clientY<20)cameraTarget.z-=.45;else if(e.clientY>innerHeight-20)cameraTarget.z+=.45}});
window.addEventListener('pointerup',e=>{if(e.pointerType==='touch'){touchPoints.delete(e.pointerId);if(touchPoints.size<2)touchPan=null}if(!dragStart)return;$('#selection-box').style.display='none';if(dragMoved){if(!dragStart.shift)selected=[];const loX=Math.min(e.clientX,dragStart.x),hiX=Math.max(e.clientX,dragStart.x),loY=Math.min(e.clientY,dragStart.y),hiY=Math.max(e.clientY,dragStart.y);for(const u of entities){if(u.owner!=='ally'||u.downed||u.dead)continue;const v=u.group.position.clone().project(camera),sx=(v.x+1)*innerWidth/2,sy=(1-v.y)*innerHeight/2;if(sx>=loX&&sx<=hiX&&sy>=loY&&sy<=hiY&&!selected.includes(u))selected.push(u)}}else if(dragStart.pointerType==='touch'){const p=worldAt(e.clientX,e.clientY),target=entityAt(p);if(buildMode||(selected.length&&(!target||target.owner!=='ally')))issueOrder(p);else selectAt(p,false)}else selectAt(dragStart.world,dragStart.shift);dragStart=null;updateSelectionUI()});

function keyDown(e){if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight',' '].includes(e.key))e.preventDefault();keys[e.key.toLowerCase()]=true;if(e.repeat)return;if(e.key==='Escape'){if(buildMode){buildMode=null;$('#build-cursor').classList.add('hidden')}}if(e.key.toLowerCase()==='p')togglePause();if(e.key===' ')cameraTarget.set(0,0,8);if(e.key.toLowerCase()==='q')command({id:'fob',action:'build'});if(e.key==='1')selectGroup('infantry');if(e.key==='2')selectGroup('vehicle');if(e.key==='3')selectGroup('air')}
window.addEventListener('keydown',keyDown);window.addEventListener('keyup',e=>keys[e.key.toLowerCase()]=false);
function selectGroup(kind){selected=entities.filter(e=>e.owner==='ally'&&e.kind===kind&&!e.dead&&!e.downed);updateSelectionUI()}

function togglePause(v=!paused){if(!started)return;paused=v;$('#pause-overlay').classList.toggle('hidden',!paused)}$('#pause-btn').onclick=()=>togglePause();$('#resume-btn').onclick=()=>togglePause(false);$('#menu-btn').onclick=()=>{started=false;paused=false;gameOver=false;$('#game-ui').classList.add('hidden');$('#main-menu').classList.remove('leaving')};
$$('.faction-card').forEach(b=>b.onclick=()=>{$$('.faction-card').forEach(x=>x.classList.remove('active'));b.classList.add('active');faction=b.dataset.faction});
$$('.map-card').forEach(b=>b.onclick=()=>{$$('.map-card').forEach(x=>x.classList.remove('active'));b.classList.add('active');mapMode=b.dataset.map});

function startGame(){started=true;paused=false;gameOver=false;resources=720;clock=0;cameraTarget.set(0,0,8);$('#main-menu').classList.add('leaving');setTimeout(()=>$('#loading-screen').classList.add('hidden'),350);$('#game-ui').classList.remove('hidden');$('#end-overlay').classList.add('hidden');
  makeTerrain();spawnAllied();spawnEnemies();makeStructure('fob',-34,24,'ally');makeStructure('helipad',-38,28,'ally');makeStructure('repair',-30,29,'ally');makeStructure('tower',-25,20,'ally');
  $('#map-name').textContent=mapMode==='desert'?'ARID FRONT':mapMode==='coast'?'BLUE SHORE':'GREEN ZONE';$('#operation-name').textContent=mapMode==='desert'?'SAND VIGIL':mapMode==='coast'?'SHORELINE HOLD':'GREEN WARD';refreshUI();selected=[];updateSelectionUI();}
$('#deploy-btn').onclick=startGame;$('#again-btn').onclick=()=>startGame();

function lineShot(a,b,color){const g=new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(a.x,.8,a.z),new THREE.Vector3(b.x,.8,b.z)]),l=new THREE.Line(g,new THREE.LineBasicMaterial({color,transparent:true,opacity:.9}));scene.add(l);projectiles.push({obj:l,type:'line',life:.12})}
function damage(e,amount){if(e.dead||e.downed)return;e.hp-=amount;if(e.hp<=0){if(e.kind==='infantry'&&e.owner==='ally'){e.hp=1;e.downed=true;e.group.rotation.z=1.35;showToast('TROOPER DOWN // MEDIC REVIVE REQUIRED')}else{e.dead=true;e.group.visible=false;if(e.kind==='vehicle'&&e.owner==='enemy'){e.owner='neutral';e.dead=false;e.group.visible=true;e.hp=0;e.group.traverse(o=>{if(o.isMesh)o.material=mat('#383b32')});showToast('VEHICLE DISABLED // RESISTANCE CAN SECURE')}}}}

function airdrop(){if(resources<160){showToast('INSUFFICIENT SUPPLY');return}resources-=160;const g=new THREE.Group(),crate=box(1.4,.8,1.1,'#8b7a50',0,.4,0),chute=new THREE.Mesh(new THREE.SphereGeometry(1.3,12,6,0,Math.PI*2,0,Math.PI/2),mat('#9b9f82'));chute.scale.y=.45;chute.position.y=3;g.add(crate,chute);g.position.set(cameraTarget.x+3,8,cameraTarget.z+3);scene.add(g);projectiles.push({obj:g,type:'drop',life:12,y:8,crate,chute,collected:false});showToast('SUPPLY DROP INBOUND')}
function startBuildAt(x,z){const cost={fob:180,tower:140,repair:110,helipad:150,sandbag:45}[buildMode];if(resources<cost){showToast('INSUFFICIENT SUPPLY');return}makeStructure(buildMode,x,z,'ally');resources-=cost;buildMode=null;$('#build-cursor').classList.add('hidden');showToast(cost===180?'FORWARD BASE ESTABLISHED':'STRUCTURE CONSTRUCTED');refreshUI()}
function command(cmd){const costs={fob:180,tower:140,repair:110,helipad:150,sandbag:45,airdrop:160,drone:130,medic:80,rifleman:55,apc:220};if(cmd.action==='build'){if(buildMode===cmd.id){buildMode=null;$('#build-cursor').classList.add('hidden');return}buildMode=cmd.id;$('#build-cursor').classList.remove('hidden');showToast('PLACE '+cmd.id.toUpperCase()+' // ESC CANCEL');return}
 if(cmd.action==='airdrop'){airdrop();return}
 if(resources<costs[cmd.id]){showToast('INSUFFICIENT SUPPLY');return}resources-=costs[cmd.id];let e;if(cmd.id==='rifleman'||cmd.id==='medic')e=makeInfantry('ally',cmd.id);else if(cmd.id==='apc')e=makeVehicle('ally',faction==='rebels'?'stolen APC':'APC');else e=makeAir('ally','drone');setEntityPos(e,-32+(entities.length%5)*1.5,22+(entities.length%3)*1.5);entities.push(e);refreshUI();showToast((cmd.id||'UNIT').toUpperCase()+' DEPLOYED')}

function refreshUI(){const live=entities.filter(e=>!e.dead&&e.owner==='ally').length;$('#resource-count').textContent=Math.floor(resources);$('#troop-count').textContent=live;$('#force-count').textContent=live+' ACTIVE';$('#game-clock').textContent=`${String(Math.floor(clock/60)).padStart(2,'0')}:${String(Math.floor(clock%60)).padStart(2,'0')}`;
 const list=$('#force-list');list.innerHTML='';const kinds=[['infantry','RIFLE / SUPPORT'],['vehicle','VEHICLE'],['air','AIR ASSET']];kinds.forEach(([k,label])=>{const n=entities.filter(e=>e.owner==='ally'&&!e.dead&&e.kind===k).length;const row=document.createElement('div');row.className='force-row';row.innerHTML=`<span class="force-sigil">${k==='infantry'?'♟':k==='vehicle'?'◆':'△'}</span><span><b>${label}</b><small>${n} ACTIVE</small></span><i>${String(n).padStart(2,'0')}</i>`;list.append(row)})}
function updateSelectionUI(){const p=$('#selection-panel');if(!selected.length){p.innerHTML='<div class="selection-placeholder"><span>⌖</span><div><b>NO UNIT SELECTED</b><small>Select a unit or drag to group</small></div></div>';return}const hp=Math.round(selected.reduce((a,e)=>a+e.hp/e.maxHp,0)/selected.length*100);p.innerHTML=`<div class="selected-head"><span>⌖ ${selected.length} UNIT${selected.length>1?'S':''} SELECTED</span><b>${hp}%</b></div><div class="selected-list">${selected.slice(0,5).map(e=>`<i class="unit-dot ${e.kind}"></i><span>${e.type.toUpperCase()}</span>`).join('')}</div>`}

const commandDefs=[{id:'rifleman',label:'RIFLEMAN',cost:55},{id:'medic',label:'MEDIC',cost:80},{id:'apc',label:'APC',cost:220},{id:'drone',label:'FPV DRONE',cost:130},{id:'fob',label:'FOB',cost:180,action:'build'},{id:'tower',label:'GUARD TOWER',cost:140,action:'build'},{id:'repair',label:'REPAIR',cost:110,action:'build'},{id:'helipad',label:'HELIPAD',cost:150,action:'build'},{id:'airdrop',label:'SUPPLY DROP',cost:160,action:'airdrop'}];
function buildCommands(){const g=$('#command-grid');g.innerHTML='';commandDefs.forEach((c,i)=>{const b=document.createElement('button');b.innerHTML=`<span>${i<9?'0'+(i+1):i+1}</span><b>${c.label}</b><small>${c.cost} SUPPLY</small>`;b.onclick=()=>command(c);g.append(b)})}buildCommands();
function showToast(text){const t=$('#toast');t.textContent=text;t.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.classList.remove('show'),2300)}

function updateSimulation(dt){if(!started||paused||gameOver)return;clock+=dt;resources+=dt*(structures.some(s=>s.type==='relay'&&s.owner==='ally')?2.2:.55);const allies=entities.filter(e=>e.owner==='ally'&&!e.dead),enemies=entities.filter(e=>e.owner==='enemy'&&!e.dead);
  for(const e of entities){if(e.dead||e.downed)continue;e.attackCooldown-=dt;if(e.owner==='enemy'&&!e.target){const visible=allies.filter(a=>Math.hypot(a.x-e.x,a.z-e.z)<24).sort((a,b)=>Math.hypot(a.x-e.x,a.z-e.z)-Math.hypot(b.x-e.x,b.z-e.z))[0];if(visible)e.target=visible;else if(Math.hypot(e.x,e.z)>5)e.order={x:0,z:0}}
    if(e.target&&(e.target.dead||e.target.owner===e.owner)){e.target=null}if(e.target){const d=Math.hypot(e.target.x-e.x,e.target.z-e.z);if(d>e.range*.8)e.order={x:e.target.x,z:e.target.z};else if(e.attackCooldown<=0&&e.damage>0){e.attackCooldown=e.kind==='air'?.8:e.kind==='vehicle'?1.2:1.05;lineShot(e,e.target,e.owner==='ally'?'#f0d08a':'#e17e60');damage(e.target,e.damage*(e.kind==='infantry'?.35:1));if(e.kind==='air'&&e.type==='drone')damage(e,55)}}
    if(e.order){const dx=e.order.x-e.x,dz=e.order.z-e.z,d=Math.hypot(dx,dz);if(d>.35){const step=Math.min(d,e.speed*dt);e.x+=dx/d*step;e.z+=dz/d*step;e.group.position.set(e.x,e.kind==='air'?3.5:0,e.z);e.group.rotation.y=Math.atan2(dx,dz);if(e.kind==='infantry')e.soldiers.forEach(s=>s.legs.forEach((leg,i)=>leg.rotation.x=Math.sin(clock*10+i)*.35))}else{e.order=null;e.group.position.set(e.x,e.kind==='air'?3.5:0,e.z)}}else if(e.kind==='infantry'){e.soldiers.forEach(s=>s.head.rotation.y=Math.sin(clock*.6)*.07)}
    if(e.kind==='air'&&e.group.userData.rotor)e.group.userData.rotor.rotation.y+=dt*16;
  }
  // medics revive downed troops
  for(const medic of allies.filter(e=>e.type==='medic'))for(const down of allies.filter(e=>e.downed)){if(Math.hypot(medic.x-down.x,medic.z-down.z)<3){down.downed=false;down.hp=down.maxHp*.5;down.group.rotation.z=0;down.soldiers.forEach(s=>s.group.position.y=0);showToast('TROOPER REVIVED')}}
  const relay=structures.find(s=>s.type==='relay');if(relay){const a=allies.filter(e=>Math.hypot(e.x-relay.x,e.z-relay.z)<7).length,en=enemies.filter(e=>Math.hypot(e.x-relay.x,e.z-relay.z)<7).length;if(a>en&&a>0){relay.owner='ally';relay.capture=(relay.capture||0)+dt}else if(en>a&&en>0){relay.capture=Math.max(0,(relay.capture||0)-dt)}else relay.capture=Math.max(0,(relay.capture||0)-dt*.15);const flag=relay.group.children.find(c=>c.userData.flag);if(flag)flag.material.color.set(relay.owner==='ally'?colors[faction]:relay.owner==='enemy'?colors.enemy:colors.neutral);const sec=Math.min(3,Math.floor(relay.capture/10));$$('.objective-progress i').forEach((x,i)=>x.style.background=i<sec?'#bdc994':'#44503b');if(relay.capture>30)finishGame(true)}
  for(const s of structures){if(s.owner!=='ally'||!s.range)continue;s.attackCooldown-=dt;const t=enemies.find(e=>Math.hypot(e.x-s.x,e.z-s.z)<s.range);if(t&&s.attackCooldown<=0){s.attackCooldown=1.25;lineShot(s,t,'#e0c77d');damage(t,s.type==='tower'?14:20)}for(const e of allies){const d=Math.hypot(e.x-s.x,e.z-s.z);if(s.type==='repair'&&d<5&&e.kind==='vehicle')e.hp=Math.min(e.maxHp,e.hp+dt*9);if(s.type==='helipad'&&d<5&&e.kind==='air')e.hp=Math.min(e.maxHp,e.hp+dt*12)}}
  for(const p of projectiles){p.life-=dt;if(p.type==='drop'){p.y=Math.max(.65,p.y-dt*3);p.obj.position.y=p.y;if(p.y<=.65){p.chute.visible=false;if(!p.collected){p.collected=true;resources+=110;showToast('SUPPLY CACHE RECOVERED // +110 SUPPLY');refreshUI()}}}if(p.type==='boom'){p.obj.scale.setScalar(1+(1-p.life)*3)}if(p.life<=0){scene.remove(p.obj);p.dead=true}}projectiles=projectiles.filter(p=>!p.dead);
  if(Math.floor(clock*3)%3===0)refreshUI();if(enemies.length===0&&clock>8)finishGame(true);if(allies.length===0)finishGame(false)
}
function finishGame(win){if(gameOver)return;gameOver=true;$('#end-title').textContent=win?'SECTOR SECURED':'FORCE WITHDRAWN';$('#end-subtitle').textContent=win?'The relay is under friendly control. The sector is secure.':'Your force has been neutralized. Regroup and redeploy.';$('#end-overlay').classList.remove('hidden')}

function drawMini(){const c=$('#minimap'),ctx=c.getContext('2d');ctx.clearRect(0,0,c.width,c.height);ctx.fillStyle=mapMode==='coast'?'#71816f':mapMode==='jungle'?'#59664d':'#777557';ctx.fillRect(0,0,c.width,c.height);ctx.strokeStyle='rgba(220,220,180,.2)';ctx.lineWidth=1;for(let i=0;i<8;i++){ctx.beginPath();ctx.moveTo(i*c.width/8,0);ctx.lineTo(i*c.width/8,c.height);ctx.stroke()}for(const e of entities){if(e.dead)continue;const x=(e.x+60)/120*c.width,y=(e.z+60)/120*c.height;ctx.fillStyle=e.owner==='ally'?colors[faction]:e.owner==='enemy'?colors.enemy:e.owner==='neutral'?'#777a68':'#aaa';ctx.beginPath();ctx.arc(x,y,e.kind==='vehicle'?4:3,0,Math.PI*2);ctx.fill()}const rx=cameraTarget.x,rz=cameraTarget.z;ctx.strokeStyle='#d5d8ae';ctx.strokeRect((rx-14+60)/120*c.width,(rz-10+60)/120*c.height,28/120*c.width,20/120*c.height)}

function resize(){renderer.setSize(innerWidth,innerHeight,false);const aspect=innerWidth/innerHeight,view=19;camera.left=-view*aspect;camera.right=view*aspect;camera.top=view;camera.bottom=-view;camera.updateProjectionMatrix();drawMini()}window.addEventListener('resize',resize);resize();

function animate(){requestAnimationFrame(animate);const dt=Math.min(clock3.getDelta(),.05);if(started&&!paused&&!gameOver)updateSimulation(dt);
  const move=.28;if(keys.arrowleft||keys.a)cameraTarget.x-=move;if(keys.arrowright||keys.d)cameraTarget.x+=move;if(keys.arrowup||keys.w)cameraTarget.z-=move;if(keys.arrowdown||keys.s)cameraTarget.z+=move;cameraTarget.x=Math.max(-45,Math.min(45,cameraTarget.x));cameraTarget.z=Math.max(-45,Math.min(45,cameraTarget.z));
  const radius=55;camera.position.set(cameraTarget.x+radius*.65,cameraTarget.y||36,cameraTarget.z+radius*.65);camera.lookAt(cameraTarget);camera.zoom=1;camera.updateProjectionMatrix();renderer.render(scene,camera);drawMini();}
makeTerrain();setTimeout(()=>$('#loading-screen').classList.add('hidden'),1800);animate();

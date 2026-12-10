<script>
 import {onMount} from 'svelte';
 import {Activity,Box,Boxes,ChevronDown,ChevronRight, CircleHelp,Command, Cpu, FolderGit2, Globe2, LayoutDashboard, ListTodo, Menu, Network, Plus, RefreshCw, Search, Settings, Terminal, X, Play, Pause, Download, ArrowUpRight, ShieldCheck, PanelRightClose} from 'lucide-svelte';
 import {seed,makeManifest} from './demo.js';
 const navigation=[{name:'Overview',icon:LayoutDashboard},{name:'Tasks',icon:ListTodo},{name:'Workspaces',icon:FolderGit2},{name:'Models',icon:Cpu},{name:'Gateways',icon:Globe2},{name:'Topology',icon:Network},{name:'Activity',icon:Activity},{name:'Settings',icon:Settings}];
 let page='Overview', mode='loading', space='default', requestedSpace='default', data={tasks:[],workspaces:[],models:[],gateways:[]}, query='', filter='All', busy=false,error='',selected=null,details='',inspecting=false, mobile=false, create=false, taskName='',goal='',workspace='',events=[],manifest='',requestId=0,detailId=0;
 const resourcePages=['Tasks','Workspaces','Models','Gateways'];
 const isName=(s)=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(s);
 const stateOf=r=>r.state||r.phase||'';
 const tone=s=>/running|ready|succeeded/i.test(s)?'good':/suspended|pending/i.test(s)?'warn':/fail|error/i.test(s)?'bad':'neutral';
 $: kind=resourcePages.includes(page)?page.toLowerCase():'tasks';
 $: rows=(data[kind]||[]).filter(r=>Object.values(r).join(' ').toLowerCase().includes(query.toLowerCase())&&(kind!=='tasks'||filter==='All'||r.state===filter));
 $: running=data.tasks.filter(x=>x.state==='Running').length;
 $: suspended=data.tasks.filter(x=>x.state==='Suspended').length;
 $: manifest=makeManifest(taskName,goal,workspace,space);
 function event(text){events=[{text,time:new Date().toLocaleTimeString()},...events].slice(0,50)}
 async function api(path,method='GET'){const r=await fetch('/api/ax/'+path,{method,headers:{'X-AX-Face':'local'}});const j=await r.json();if(!r.ok)throw Error(j.error+(j.detail?' — '+j.detail:''));return j}
 async function refresh(){
   if(busy)return;
   const id=++requestId;busy=true;error='';
   try{
    mode=(await api('mode')).mode;
    if(mode==='demo'){if(!data.tasks.length&&space==='default')data=structuredClone(seed);if(space!=='default')data={tasks:[],workspaces:[],models:[],gateways:[]};}
    else{const ks=['tasks','workspaces','models','gateways'];const results=await Promise.all(ks.map(k=>api(k+'/list?atespace='+encodeURIComponent(space))));if(id===requestId)data=Object.fromEntries(ks.map((k,i)=>[k,results[i].items]));}
   }catch(e){error=e.message;data={tasks:[],workspaces:[],models:[],gateways:[]};}finally{if(id===requestId)busy=false;}
 }
 onMount(()=>{refresh();const timer=setInterval(()=>{if(mode==='live'&&!create&&!busy)refresh()},15000);return()=>clearInterval(timer)});
 function navigate(p){page=p;query='';filter='All';selected=null;detailId++;mobile=false}
 async function inspect(row,k=kind){selected={row,kind:k};details='';const id=++detailId;inspecting=true;try{const out=mode==='demo'?JSON.stringify(row,null,2):(await api(k+'/inspect/'+row.name+'?atespace='+encodeURIComponent(space))).output;if(id===detailId)details=out;}catch(e){if(id===detailId)details=e.message;}finally{if(id===detailId)inspecting=false;}}
 async function act(action){if(!selected||selected.kind!=='tasks'||busy)return;const row=selected.row;busy=true;error='';try{if(mode==='demo'){const next={...row,state:action==='resume'?'Running':'Suspended'};data={...data,tasks:data.tasks.map(t=>t.name===row.name?next:t)};selected={kind:'tasks',row:next};details=JSON.stringify(next,null,2);}else{await api('tasks/'+action+'/'+row.name+'?atespace='+encodeURIComponent(space),'POST');selected=null;detailId++;}event(action+' · '+row.name);}catch(e){error=e.message;}finally{busy=false;if(mode==='live')refresh();}}
 function changeSpace(){if(busy||!isName(requestedSpace)){error='Use a valid lowercase atespace name.';return}space=requestedSpace;selected=null;detailId++;data={tasks:[],workspaces:[],models:[],gateways:[]};refresh()}
 function openCreate(){taskName='';goal='';workspace=data.workspaces[0]?.name||'';create=true}
 function exportManifest(){if(!isName(taskName)||!isName(workspace)||!goal.trim())return;const blob=new Blob([manifest],{type:'application/json'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=taskName+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);event('Manifest exported · '+taskName);create=false}
 function demoCreate(){if(mode!=='demo'||!isName(taskName)||!isName(workspace)||!goal.trim()||data.tasks.some(t=>t.name===taskName))return;data={...data,tasks:[{name:taskName,atespace:space,state:'Suspended',actor:taskName,age:'now',goal},...data.tasks]};event('Demo task created · '+taskName);create=false;navigate('Tasks')}
 const columns={tasks:['Task','State','Actor','Age'],workspaces:['Workspace','Phase','Git repos','MCP servers'],models:['Model','Provider','Model ID'],gateways:['Gateway','Egress rules']};
</script>
<svelte:head><title>AX Face | {page}</title></svelte:head>
<div class="shell">
 <aside class:mobileOpen={mobile}>
  <div class="brand"><div class="brandmark"><Boxes size={23}/></div><div><strong>ax<span>face.</span></strong><small>AGENT CONTROL PLANE</small></div></div>
  <div class="space"><div class="spaceicon"><Box size={18}/></div><div><b>{space}</b><small>Current atespace</small></div><ChevronDown size={15}/></div>
  <div class="navlabel">WORKSPACE</div>
  {#each navigation.slice(0,6) as item}<button class:active={page===item.name} class="nav" on:click={()=>navigate(item.name)}><svelte:component this={item.icon} size={18}/>{item.name}{#if page===item.name}<ChevronRight size={14} class="end"/>{/if}</button>{/each}
  <div class="navlabel">SYSTEM</div>
  {#each navigation.slice(6) as item}<button class:active={page===item.name} class="nav" on:click={()=>navigate(item.name)}><svelte:component this={item.icon} size={18}/>{item.name}</button>{/each}
  <div class="sidebarfoot"><div class="connection"><span class:live={mode==='live'&&!error}></span><div><b>{mode==='live'?'Local AX bridge':mode==='demo'?'Demo environment':'Checking connection'}</b><small>{error?'Attention required':'AX Face v0.1.0'}</small></div></div><a href="https://github.com/google/ax" target="_blank" rel="noreferrer"><CircleHelp size={16}/> AX documentation <ArrowUpRight size={13}/></a></div>
 </aside>
 <main>
  <header><div class="crumb"><button class="icon mobiletoggle" aria-label="Toggle navigation" on:click={()=>mobile=!mobile}><Menu size={21}/></button><span>Console</span><ChevronRight size={14}/><b>{page}</b></div><div class="headeractions"><span class="mode">{mode==='demo'?'DEMO DATA':mode==='live'?'LIVE BRIDGE':'CONNECTING'}</span><button class="icon" aria-label="Refresh" disabled={busy} on:click={refresh}><RefreshCw size={18} class={busy?'spin':''}/></button><div class="avatar">AX</div></div></header>
  <div class="content">
   <div class="heading"><div><div class="eyebrow"><span class="dot"></span> AGENT EXECUTOR / {space.toUpperCase()}</div><h1>{page==='Overview'?'Mission control':page}</h1><p>{page==='Overview'?'Observe, manage and orchestrate autonomous agent workloads.':page==='Topology'?'Explore the resources in your current execution environment.':page==='Settings'?'Configure your local console and atespace.':page==='Activity'?'Operations recorded by this browser session.':'Inspect and operate AX resources in your current atespace.'}</p></div><button class="primary" on:click={openCreate}><Plus size={18}/> New task</button></div>
   {#if error}<div class="error" role="alert">{error}</div>{/if}
   {#if page==='Overview'}
    <div class="stats">{#each [{label:'Total tasks',value:data.tasks.length,icon:ListTodo,desc:'In this atespace'},{label:'Running',value:running,icon:Activity,desc:'Active execution'},{label:'Suspended',value:suspended,icon:Pause,desc:'Awaiting resume'},{label:'Workspaces',value:data.workspaces.length,icon:FolderGit2,desc:'Available environments'}] as stat}<div class="stat"><div class="stathead">{stat.label}<svelte:component this={stat.icon} size={17}/></div><strong>{stat.value}</strong><small>{stat.desc}</small></div>{/each}</div>
    <div class="sectionhead"><div><h2>Execution overview</h2><p>Resource inventory · not a dependency graph</p></div><button class="secondary" on:click={()=>navigate('Topology')}>Explore topology <ChevronRight size={15}/></button></div>
    <div class="topology"><div class="hub"><Boxes size={25}/><strong>AX Control Plane</strong><small>{space}</small></div><div class="branches">{#each [{n:'Tasks',i:ListTodo},{n:'Workspaces',i:FolderGit2},{n:'Models',i:Cpu},{n:'Gateways',i:ShieldCheck}] as node}<button class="node" on:click={()=>navigate(node.n)}><svelte:component this={node.i} size={20}/><b>{node.n}</b><span>{data[node.n.toLowerCase()].length} resources</span></button>{/each}</div></div>
    <div class="sectionhead"><div><h2>Tasks</h2><p>Current agent workloads</p></div><button class="secondary" on:click={()=>navigate('Tasks')}>All tasks <ChevronRight size={15}/></button></div>
   {/if}
   {#if page==='Overview'||resourcePages.includes(page)}
    <div class="tablebox"><div class="toolbar"><label class="search"><Search size={17}/><input placeholder="Search resources..." bind:value={query}/></label>{#if kind==='tasks'}<select aria-label="Task state filter" bind:value={filter}>{#each ['All',...new Set(data.tasks.map(t=>t.state))] as s}<option>{s}</option>{/each}</select>{/if}<span class="count">{rows.length} resources</span></div>
    <div class="table-scroll"><table><thead><tr>{#each columns[kind] as col}<th>{col}</th>{/each}<th></th></tr></thead><tbody>
    {#each rows as row (row.name)}<tr><td><button class="rowname" on:click={()=>inspect(row)}><span class="resourceicon">{#if kind==='tasks'}<Box size={16}/>{:else}<Boxes size={16}/>{/if}</span><span><b>{row.name}</b><small>{row.atespace}</small></span></button></td>
     {#if kind==='tasks'}<td><span class={'status '+tone(row.state)}><i></i>{row.state}</span></td><td>{row.actor}</td><td>{row.age}</td>{:else if kind==='workspaces'}<td><span class={'status '+tone(row.phase)}><i></i>{row.phase}</span></td><td>{row.repos}</td><td>{row.mcp}</td>{:else if kind==='models'}<td>{row.provider}</td><td>{row.model}</td>{:else}<td>{row.rules}</td>{/if}<td><button class="icon" aria-label={'Inspect '+row.name} on:click={()=>inspect(row)}><ChevronRight size={17}/></button></td></tr>{:else}<tr><td colspan={columns[kind].length+1} class="empty">{busy?'Loading resources…':'No resources match this view.'}</td></tr>{/each}
    </tbody></table></div></div>
   {:else if page==='Topology'}
    <div class="topology large"><div class="hub"><Boxes size={27}/><strong>AX Control Plane</strong><small>{space}</small></div><div class="branches">{#each resourcePages as p}<div class="nodegroup"><button class="node" on:click={()=>navigate(p)}><Boxes size={20}/><b>{p}</b><span>{data[p.toLowerCase()].length} resources</span></button>{#each data[p.toLowerCase()] as r}<button class="leaf" on:click={()=>inspect(r,p.toLowerCase())}><span class="dot"></span>{r.name}</button>{/each}</div>{/each}</div></div><p class="hint">Inventory grouping only. Actual task-to-resource dependencies are not inferred.</p>
   {:else if page==='Activity'}
    <div class="tablebox events">{#each events as e}<div><Activity size={17}/><b>{e.text}</b><span>{e.time}</span></div>{:else}<p class="empty">No console actions recorded yet.</p>{/each}</div><p class="hint">Session activity is not a persistent security audit log.</p>
   {:else if page==='Settings'}
    <div class="settings tablebox"><h2>Connection</h2><p>Mode: <b>{mode}</b>. Live access uses the AX CLI installed on this computer and its active cluster context.</p><label>Atespace<input bind:value={requestedSpace} placeholder="default"/></label><button class="primary" disabled={busy} on:click={changeSpace}>Apply atespace</button><h2>Local runtime</h2><p>Start the bridge with <code>AX_FACE_LIVE=1 npm run dev</code>. Keep it on loopback; it has no multi-user authentication.</p><a href="https://github.com/google/ax" target="_blank" rel="noreferrer">AX upstream documentation ↗</a></div>
   {/if}
  </div>
  <footer>AX Face <span>Independent operator console for Google AX</span><span>v0.1.0</span></footer>
 </main>
 {#if selected}<section class="inspector" aria-label="Resource inspector"><div class="inspectorhead"><div><small>{selected.kind.toUpperCase()}</small><h2>{selected.row.name}</h2></div><button class="icon" aria-label="Close inspector" on:click={()=>{selected=null;detailId++}}><PanelRightClose size={20}/></button></div><div class="inspectorbody">{#if stateOf(selected.row)}<span class={'status '+tone(stateOf(selected.row))}><i></i>{stateOf(selected.row)}</span>{/if}<h3>Resource definition</h3><pre>{inspecting?'Loading…':details}</pre>{#if selected.kind==='tasks'}<div class="actions"><button class="secondary" disabled={busy||selected.row.state!=='Running'} on:click={()=>act('suspend')}><Pause size={16}/> Suspend</button><button class="primary" disabled={busy||selected.row.state!=='Suspended'} on:click={()=>act('resume')}><Play size={16}/> Resume</button></div>{/if}<p class="hint">{mode==='demo'?'Sample data; actions change this demo only.':'Commands use your local AX context.'}</p></div></section>{/if}
 {#if create}<div class="overlay"><section class="modal" role="dialog" aria-modal="true" aria-label="New task"><div class="inspectorhead"><div><small>TASK BUILDER</small><h2>Define an agent task</h2></div><button class="icon" aria-label="Close" on:click={()=>create=false}><X size={21}/></button></div><div class="modalbody"><label>Task name<input bind:value={taskName} placeholder="research-agent"/></label><label>Goal<textarea bind:value={goal} rows="4" placeholder="What should this agent accomplish?"></textarea></label><label>Existing workspace<input bind:value={workspace} placeholder="research-lab" list="workspaces"/><datalist id="workspaces">{#each data.workspaces as w}<option value={w.name}/>{/each}</datalist></label><p class="hint">Use an existing AX workspace with a configured execution profile. Tasks begin suspended. Live creation requires applying the exported manifest with the AX CLI.</p><pre>{manifest}</pre><div class="actions"><button class="secondary" disabled={!isName(taskName)||!isName(workspace)||!goal.trim()} on:click={exportManifest}><Download size={16}/> Export manifest</button>{#if mode==='demo'}<button class="primary" disabled={!isName(taskName)||!isName(workspace)||!goal.trim()||data.tasks.some(t=>t.name===taskName)} on:click={demoCreate}>Create demo task</button>{/if}</div></div></section></div>{/if}
</div>
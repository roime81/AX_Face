<script>
 import {onMount} from 'svelte';
 import {Boxes,ArrowRight,LockKeyhole,ShieldCheck,Eye,EyeOff,Server,Database,LogIn,RefreshCw} from 'lucide-svelte';
 import App from './App.svelte';
 import {apiFetch,originError} from './api.js';
 let state='checking',username='',password='',showPassword=false,busy=false,error='',actor='',expectedOrigin='',mustChange=false,newUser='',currentPassword='',newPassword='',confirmPassword='',notice='';
 let generation=0;
 async function check(){
  const id=++generation;state='checking';error='';
  try{
   const r=await apiFetch('/api/auth/session',{cache:'no-store',credentials:'same-origin'});
   if(id!==generation)return;
   if(r.status===401){state='login';return}
   if(!r.ok){if(r.status===403)throw Error(originError(await r.json()));throw Error('Unable to check your session. Check the server connection.')}
   const j=await r.json();enterSession(j);
  }catch(e){if(id===generation){state='error';error=e.message}}
 }
 async function signIn(){
  if(busy||!username||!password)return;busy=true;error='';expectedOrigin='';
  try{
   const r=await apiFetch('/api/auth/login',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','X-AX-Face':'local'},body:JSON.stringify({username,password})});
   let j;try{j=await r.json()}catch{throw Error('Unable to reach AX Face. Check the browser URL.')}
   if(!r.ok){if(r.status===403&&typeof j.expectedOrigin==='string'){try{const u=new URL(j.expectedOrigin);if(['http:','https:'].includes(u.protocol)&&u.origin===j.expectedOrigin&&u.origin!==window.location.origin)expectedOrigin=u.origin}catch{}password='';showPassword=false}throw Error(r.status===403?originError(j):(j.error||'Sign-in failed'))}
   password='';showPassword=false;notice='';enterSession(j);
  }catch(e){error=e.message}finally{busy=false}
 }
 function enterSession(j){actor=j.actor;username=j.username||username;mustChange=!!j.mustChange;state='authenticated';if(mustChange)openChange()}
 function openChange(){newUser=username;currentPassword='';newPassword='';confirmPassword='';error='';state='change'}
 function cancelChange(){if(!mustChange){state='authenticated';error='';currentPassword='';newPassword='';confirmPassword=''}}
 async function changeCredentials(){
  if(busy||!newUser||!currentPassword||newPassword.length<12||newPassword!==confirmPassword)return;
  busy=true;error='';
  try{
   const r=await apiFetch('/api/auth/change-credentials',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:newUser,currentPassword,newPassword})});
   const j=await r.json();if(!r.ok)throw Error(r.status===403&&j.reason?originError(j):j.error||'Unable to update credentials.');
   username=newUser;password='';currentPassword='';newPassword='';confirmPassword='';mustChange=false;actor='';state='login';notice='Credentials updated. Sign in using your new username and password.';document.documentElement.dataset.theme='light';
  }catch(e){error=e.message}finally{busy=false}
 }
 function expired(){if(!['authenticated','change'].includes(state))return;generation++;actor='';password='';state='login';error='Your session has ended. Please sign in again.';document.documentElement.dataset.theme='light'}
 async function signOut(){
  if(busy)return;busy=true;error='';
  try{
   const r=await apiFetch('/api/auth/logout',{method:'POST',credentials:'same-origin',headers:{'X-AX-Face':'local'}});
   if(!r.ok){if(r.status===403)throw Error(originError(await r.json()));throw Error('Sign-out failed. Please retry.')}
   generation++;actor='';password='';username='';mustChange=false;currentPassword='';newPassword='';confirmPassword='';state='login';document.documentElement.dataset.theme='light';
  }catch(e){error=e.message}finally{busy=false}
 }
 $: if(state!=='authenticated'&&typeof document!=='undefined')document.title='AX Face | Sign in';
 onMount(()=>{check();window.addEventListener('ax-face-session-ended',expired);return()=>window.removeEventListener('ax-face-session-ended',expired)});
</script>
{#if state==='authenticated'}
 <App onSignOut={signOut} signingOut={busy} sessionError={error} onChangeCredentials={openChange} loginName={username}/>
{:else}
 <div class="auth-shell">
  <section class="auth-art" aria-label="AX Face">
   <div class="auth-brand"><div class="auth-logo"><Boxes size={28}/></div><span>ax<strong>face.</strong></span></div>
   <div class="auth-visual" aria-hidden="true">
    <div class="auth-ring ring1"></div><div class="auth-ring ring2"></div><div class="auth-ring ring3"></div><div class="auth-center"><Boxes size={52}/></div>
    <div class="auth-satellite sat-a"><Server size={21}/></div><div class="auth-satellite sat-b"><Database size={21}/></div><div class="auth-satellite sat-c"><ShieldCheck size={21}/></div>
   </div>
   <div class="auth-copy"><span>PRIVATE AGENT CONTROL PLANE</span><h1>Your agents.<br/>Your control.</h1><p>Manage real agent workloads inside your own infrastructure.</p></div>
   <div class="auth-art-foot"><ShieldCheck size={16}/> Independent console for Google AX</div>
  </section>
  <main class="auth-main">
   <div class="auth-mobile-brand"><Boxes size={25}/> axface.</div>
   <div class="auth-card">
    <div class="auth-lock"><LockKeyhole size={23}/></div>
    <div class="auth-kicker">OPERATOR ACCESS</div>
    <h2>{state==='change'?'Change administrator credentials':'Sign in to AX Face'}</h2>
    <p class="auth-subtitle">{state==='change'?(mustChange?'Change the initial password before accessing the control plane.':'Update your sign-in username and password.'):'Enter your operator credentials to access your private control plane.'}</p>
    {#if state==='checking'}<p role="status">Checking your session…</p>
    {:else if state==='error'}<div class="error" role="alert">{error}</div><button class="primary auth-submit" on:click={check}><RefreshCw size={17}/> Retry connection</button>
    {:else if state==='change'}
     {#if error}<div class="error" role="alert">{error}</div>{/if}
     <form on:submit|preventDefault={changeCredentials}>
      <label for="new-user">New username</label><input id="new-user" autocomplete="username" required maxlength="128" bind:value={newUser}/>
      <label for="current-password">Current password</label><input id="current-password" type="password" autocomplete="current-password" required bind:value={currentPassword}/>
      <label for="new-password">New password</label><input id="new-password" type="password" autocomplete="new-password" required minlength="12" maxlength="1024" bind:value={newPassword}/>
      <label for="confirm-password">Confirm new password</label><input id="confirm-password" type="password" autocomplete="new-password" required minlength="12" bind:value={confirmPassword}/>
      <button class="primary auth-submit" disabled={busy||!newUser||!currentPassword||newPassword.length<12||newPassword!==confirmPassword} type="submit">Save credentials <ArrowRight size={18}/></button>
      {#if !mustChange}<button type="button" class="secondary auth-submit" on:click={cancelChange}>Cancel</button>{:else}<button type="button" class="secondary auth-submit" on:click={signOut}>Sign out</button>{/if}
     </form>
    {:else}
     {#if notice}<p role="status">{notice}</p>{/if}
     {#if error}<div class="error" role="alert">{error}{#if expectedOrigin}<p>Configured address: <a href={expectedOrigin} rel="noreferrer">{expectedOrigin}</a></p>{/if}</div>{/if}
     <form on:submit|preventDefault={signIn}>
      <label for="operator-name">Username</label><input id="operator-name" name="username" autocomplete="username" required maxlength="1024" bind:value={username} placeholder="Enter your username"/>
      <label for="operator-password">Password</label><div class="auth-password"><input id="operator-password" name="password" autocomplete="current-password" type={showPassword?'text':'password'} required maxlength="1024" bind:value={password} placeholder="Enter your password"/><button type="button" class="icon" aria-label={showPassword?'Hide password':'Show password'} on:click={()=>showPassword=!showPassword}>{#if showPassword}<EyeOff size={19}/>{:else}<Eye size={19}/>{/if}</button></div>
      <button class="primary auth-submit" disabled={busy||!username||!password} type="submit">{busy?'Signing in…':'Sign in'}<ArrowRight size={18}/></button>
     </form>
     <div class="auth-note"><ShieldCheck size={18}/><span>First-time private installations can use admin / admin, then must change the password. Existing installations use their saved credentials.</span></div>
    {/if}
   </div>
   <div class="auth-footer">AX Face · Private infrastructure · Secure operator access</div>
  </main>
 </div>
{/if}

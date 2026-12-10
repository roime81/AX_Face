function request(path,options={},proof){
 return fetch(path,{...options,mode:'same-origin',credentials:'same-origin',referrerPolicy:'same-origin',headers:{...options.headers,'X-AX-Face':'local','X-AX-Face-Origin':window.location.origin,...(proof?{'X-AX-Face-Origin-Proof':proof}:{})}});
}
let originProof='',pendingChallenge;
async function challenge(){
 if(!pendingChallenge){
  pendingChallenge=(async()=>{
   const response=await request('/api/auth/origin-challenge',{cache:'no-store'});
   if(!response.ok)throw Error('Unable to establish the private Codespaces origin challenge.');
   const {token}=await response.json();
   if(!/^[a-f0-9]{64}$/.test(token||''))throw Error('Invalid origin challenge response.');
   originProof=token;return token;
  })().finally(()=>{pendingChallenge=null});
 }
 return pendingChallenge;
}
export async function apiFetch(path,options={}){
 const response=await request(path,options,originProof);
 if(response.status!==403)return response;
 let data;try{data=await response.clone().json()}catch{return response}
 // Retry only a request rejected by origin validation before any action ran.
 if(data.proxyChallenge!==true||!['origin-mismatch','missing-origin'].includes(data.reason))return response;
 try{return await request(path,options,await challenge())}catch{return response}
}
export function originError(data){
 const configured=typeof data?.expectedOrigin==='string'?data.expectedOrigin:'';
 const received=typeof data?.receivedOrigin==='string'?data.receivedOrigin:'';
 return (data?.error||'Request rejected')+(data?.reason?' ['+data.reason+']':'')+(configured?' Browser: '+window.location.origin+'; configured: '+configured+'.':'')+(received?' HTTP Origin received: '+received+'.':'');
}

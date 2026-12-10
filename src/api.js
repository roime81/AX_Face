export function apiFetch(path,options={}){
 return fetch(path,{...options,mode:'same-origin',credentials:'same-origin',referrerPolicy:'same-origin',headers:{...options.headers,'X-AX-Face':'local','X-AX-Face-Origin':window.location.origin}});
}
export function originError(data){
 const configured=typeof data?.expectedOrigin==='string'?data.expectedOrigin:'';
 return (data?.error||'Request rejected')+(data?.reason?' ['+data.reason+']':'')+(configured?' Browser: '+window.location.origin+'; configured: '+configured+'.':'');
}

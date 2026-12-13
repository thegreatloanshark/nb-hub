/* NB Hub version of the catalog sign-in (replaces the catalog's own Clerk app).
   The catalog runs inside the hub, which already has the person signed in with the hub's Clerk app; the
   /catalog-app/api/* routes read that session (cookie) and check hub access in Convex. So "signing in" here
   only asks the hub who is signed in. Same window.CatalogClerk interface as before. */
(function(){
 let me=null;
 async function who(){
  if(me)return me;
  const r=await fetch('./api/session',{cache:'no-store',credentials:'same-origin'});
  if(!r.ok)throw new Error('Not signed in');
  me=await r.json();
  return me;
 }
 const fake=m=>({user:{primaryEmailAddress:{emailAddress:m.email}},session:{status:'active',getToken:async()=>'hub-session'}});
 function goSignIn(){const top=window.top||window;top.location.href='/sign-in?redirect_url='+encodeURIComponent(top.location.pathname+top.location.search);}
 async function signedIn(){try{return fake(await who());}catch(e){goSignIn();throw e;}}
 window.CatalogClerk={
  signedIn,
  onSignedIn:async fn=>{try{fn(fake(await who()));}catch(_){}return()=>{};},
  token:async()=>{try{await who();return 'hub-session';}catch(_){return null;}},
  signOut:async()=>{},
  signOutAndReload:async()=>{(window.top||window).location.href='/';}
 };
})();

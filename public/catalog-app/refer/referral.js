(() => {
  'use strict';
  const status = document.getElementById('attribution-message');
  const form = document.getElementById('referral-form');
  const submit = document.getElementById('submit-referral');
  const token = new URLSearchParams(location.search).get('ref');
  if (!token) { status.textContent = 'To submit a referral, open the unique link shared by your Vertical Head. This preview does not accept submissions.'; return; }
  if (!/^[A-Za-z0-9_-]{6,64}$/.test(token)) { status.textContent = 'This referral link is invalid. Please request a new link from your Vertical Head.'; return; }
  status.textContent = 'Referral link provided. Verification and secure submission are not connected yet; please do not enter personal details for submission.';
  // SECURITY: Do not activate submission merely because a token is present.
  // Integrate an authenticated backend GET /api/referral-config?ref=<token>
  // and enable only upon a verified active campaign result.
  form.addEventListener('submit', (event) => event.preventDefault());
  submit.disabled = true;
})();


// NB Hub: the VH is already signed in to the hub, so the profile comes from the hub's referral directory
// (no OTP). /api/vh/profile answers with the signed-in VH's name, DSA code, email and phone.
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const message=$('vh-auth-status'), verifyBox=$('vh-verify'), profile=$('vh-profile'), phone=$('vh-mobile'), send=$('vh-send-otp');
  if(!profile)return;
  if(verifyBox)verifyBox.hidden=true;
  if(send)send.hidden=true;
  if(phone)phone.closest('label')?.setAttribute('hidden','');
  message.textContent='Loading your profile…';
  fetch('/api/vh/profile',{cache:'no-store',credentials:'same-origin'}).then(async r=>{
    const vh=await r.json().catch(()=>({}));
    if(!r.ok)throw new Error(vh.error||'Your profile is not in the referral directory.');
    $('vh-name').value=vh.name; $('vh-dsa').value=vh.dsaCode; $('vh-email').value=vh.email; $('vh-contact').value=vh.phone;
    $('vh-designation').value=vh.designation; $('vh-designation').disabled=false;
    profile.hidden=false;
    message.textContent='Profile loaded from NB Hub. Your referral link, QR and flyers are in NB Referrals.';
  }).catch(e=>{message.textContent=e.message;});
})();

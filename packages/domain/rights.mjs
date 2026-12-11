// Pure eligibility guard; server must load authoritative license and asset records.
export function canPublish(track, now=Date.now()){
 if(!track || track.status!=='approved'||track.assetStatus!=='ready'||track.rightsVerified!==true) return false;
 if(track.licenseType==='independent') return true;
 if(track.licenseType!=='partner'||track.agreementStatus!=='active'||track.consent!==true||!Array.isArray(track.scopes)||!track.scopes.includes('ad_supported_streaming'))return false;
 const from=Date.parse(track.validFrom),to=track.validTo==null?Infinity:Date.parse(track.validTo);
 return Number.isFinite(from)&&!Number.isNaN(to)&&now>=from&&now<to;
}

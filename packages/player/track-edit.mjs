// Pure helpers for editing a track's details and artwork, and for multi-select in the library.
export const ARTWORK_MAX_BYTES=5*1024*1024;
export const EDIT_FIELDS=['title','artist','album','genre','year'];

// Validates and trims the details typed in the edit dialog. Title is required; year is empty or four digits.
export function cleanMetadata(input={}){
  const out={};
  for(const key of EDIT_FIELDS)out[key]=String(input[key]??'').trim().replace(/\s+/g,' ');
  if(!out.title)return {ok:false,error:'Title cannot be empty.'};
  if(out.title.length>200||out.artist.length>200||out.album.length>200||out.genre.length>100)return {ok:false,error:'Keep names under 200 characters.'};
  if(out.year&&!/^\d{4}$/.test(out.year))return {ok:false,error:'Year must be four digits, such as 2019.'};
  return {ok:true,patch:out};
}

// Returns a message when the chosen file cannot be used as artwork, or null when it can.
export function artworkProblem(file){
  if(!file)return 'Choose an image.';
  if(!String(file.type||'').startsWith('image/'))return 'Artwork must be an image file.';
  if(file.size>ARTWORK_MAX_BYTES)return 'Artwork must be 5 MB or smaller.';
  return null;
}

// Returns a new Set with the id added when absent, or removed when present.
export function toggleSelection(selected,id){
  const next=new Set(selected);
  if(next.has(id))next.delete(id);else next.add(id);
  return next;
}

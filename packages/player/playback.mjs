// Playback helpers that do not touch the DOM, so they can be unit tested.
const MIME_BY_EXT={mp3:'audio/mpeg',m4a:'audio/mp4',aac:'audio/aac',wav:'audio/wav',flac:'audio/flac',ogg:'audio/ogg'};

// Returns a MIME type the browser can use for a local file. iOS needs an explicit type for some
// files (for example .m4a) and will not play a blob whose type is empty.
export function mimeFor(name='',type=''){
  if(typeof type==='string'&&type.startsWith('audio/'))return type;
  const ext=String(name).split('.').pop().toLowerCase();
  return MIME_BY_EXT[ext]||'audio/mpeg';
}

// Wraps a File in a Blob with a usable type when the File has none.
export function playableBlob(file){
  const type=mimeFor(file.name,file.type);
  return file.type===type?file:new Blob([file],{type});
}

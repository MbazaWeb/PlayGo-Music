import {readMetadata} from './metadata.mjs';

// Audio files chosen from a folder or file picker. The picker is the user's approval; nothing is read until they choose.
export const AUDIO_NAME=/\.(mp3|mp2|wav|wave|flac|ogg|oga|opus|m4a|mp4|aac|alac|aiff|aif|caf|wma|amr|ape|wv|webm|mka)$/i;
export const MAX_SCAN_FILE_BYTES=250*1024*1024;

export function audioCandidates(files){
  return Array.from(files)
    .filter(f=>AUDIO_NAME.test(f.name)&&f.size>0)
    .map(file=>({file,path:file.webkitRelativePath||file.name}));
}

// Reads each file's own tags (title, artist, album, genre, release year). AI tagging is not used.
export async function tagCandidates(candidates,read=readMetadata){
  const tagged=[];
  for(const c of candidates){
    const meta=await read(c.file);
    tagged.push({
      ...c,
      title:meta.title,
      artist:meta.artist,
      album:meta.album,
      genre:meta.genre,
      year:meta.year||'',
      tooLarge:c.file.size>MAX_SCAN_FILE_BYTES
    });
  }
  return tagged;
}

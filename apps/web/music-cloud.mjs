const bucket='playgo-private-music';
const hashPattern=/^[a-f0-9]{64}$/;

export function musicCloud({supabaseUrl,supabasePublishableKey}){
  if(!supabaseUrl||!supabasePublishableKey)return null;
  let base;
  try{base=new URL(supabaseUrl)}catch{return null}
  if(base.protocol!=='https:'||base.username||base.password||base.pathname!=='/')return null;
  const origin=base.origin;
  let session=null;

  async function request(path,{token,body,method='GET',headers={},timeout=30000}={}){
    const response=await fetch(origin+path,{
      method,body,signal:AbortSignal.timeout(timeout),
      headers:{apikey:supabasePublishableKey,...(token?{Authorization:'Bearer '+token}:{}),...headers}
    });
    if(!response.ok){
      const payload=await response.json().catch(()=>null);
      const error=Error(response.status===401?'Sign in again to sync music.':'Cloud request failed ('+response.status+').');
      error.status=response.status;
      error.code=payload?.code||payload?.error;
      throw error;
    }
    return response;
  }

  async function authenticate(grant,credentials){
    const response=await request('/auth/v1/token?grant_type='+grant,{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(credentials)
    });
    const data=await response.json();
    if(!data.access_token||!data.refresh_token||!/^[a-f0-9-]{36}$/i.test(data.user?.id||''))throw Error('Invalid cloud session.');
    session={id:data.user.id,token:data.access_token,refresh:data.refresh_token,expires:Date.now()+Number(data.expires_in||0)*1000};
    return session;
  }

  async function current(){
    if(!session)throw Error('Sign in to sync music.');
    if(session.expires<Date.now()+30000)return authenticate('refresh_token',{refresh_token:session.refresh});
    return session;
  }

  return {
    get signedIn(){return !!session},
    signIn:(email,password)=>authenticate('password',{email,password}),
    signOut(){session=null},
    async upload(track){
      if(!hashPattern.test(track.hash)||!track.file?.size)throw Error('Invalid song data.');
      const {id,token}=await current();
      const body=new FormData();
      body.append('cacheControl','0');
      body.append('metadata',JSON.stringify({filename:track.key?.split('|')[0]||track.title}));
      body.append('',track.file);
      try{
        await request('/storage/v1/object/'+bucket+'/'+id+'/'+track.hash,{
          token,method:'POST',body,headers:{'x-upsert':'false'},timeout:180000
        });
      }catch(error){
        if(error.status!==409&&error.code!=='Duplicate'&&error.code!=='ResourceAlreadyExists')throw error;
      }
    },
    async *tracks(){
      const {id,token}=await current();
      for(let offset=0;;offset+=100){
        const response=await request('/storage/v1/object/list/'+bucket,{
          token,method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({prefix:id+'/',limit:100,offset,sortBy:{column:'name',order:'asc'}})
        });
        const tracks=await response.json();
        yield* tracks.filter(track=>hashPattern.test(track.name));
        if(tracks.length<100)return;
      }
    },
    async download(item){
      const {id,token}=await current();
      const response=await request('/storage/v1/object/authenticated/'+bucket+'/'+id+'/'+item.name,{
        token,timeout:180000
      });
      const blob=await response.blob();
      const filename=item.user_metadata?.filename||item.metadata?.filename||item.name;
      const type=blob.type.startsWith('audio/')?blob.type:'audio/x-playgo';
      return new File([blob],filename,{type});
    }
  };
}

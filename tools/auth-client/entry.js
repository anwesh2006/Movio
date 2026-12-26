import {AuthClient} from '@supabase/auth-js';
// Official GoTrue client owns verifier creation, email confirmation code exchange and token refresh.
export function createAuth(config,storage,key){
 return new AuthClient({url:config.url+'/auth/v1',headers:{apikey:config.key},storage,storageKey:key,flowType:'pkce',detectSessionInUrl:false,persistSession:true,autoRefreshToken:true});
}

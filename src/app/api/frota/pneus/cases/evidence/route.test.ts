import {it,expect,vi,beforeEach} from 'vitest';
const m=vi.hoisted(()=>({access:vi.fn(),admin:vi.fn(),upload:vi.fn(),signed:vi.fn()}));
vi.mock('@/services/supabase/tireCaseAccess',()=>({tireCaseAccess:m.access}));
vi.mock('@/lib/supabase/admin',()=>({createAdminClient:m.admin}));
import {POST,GET} from './route';
const id='00000000-0000-4000-8000-000000000001';
beforeEach(()=>{vi.resetAllMocks();m.access.mockResolvedValue({company:{id:'private-test'},userId:'tester'});const q={select:vi.fn().mockReturnThis(),eq:vi.fn().mockReturnThis(),maybeSingle:vi.fn().mockResolvedValue({data:{id}})};m.admin.mockReturnValue({from:()=>q,storage:{from:()=>({upload:m.upload,createSignedUrl:m.signed})}});m.upload.mockResolvedValue({error:null});});
function request(bytes:Uint8Array){const f=new FormData();f.set('caseId',id);f.set('file',new File([bytes as BlobPart],'test.png',{type:'image/png'}));return new Request('https://example.test/api/evidence',{method:'POST',headers:{origin:'https://example.test'},body:f});}
it('rejeita arquivo com conteúdo não reconhecido sem enviar ao storage',async()=>{expect((await POST(request(new Uint8Array([1,2,3])))).status).toBe(400);expect(m.upload).not.toHaveBeenCalled();});
it('grava anexo somente no prefixo privado do registro',async()=>{const png=new Uint8Array(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l1sAAAAASUVORK5CYII=','base64'));expect((await POST(request(png))).status).toBe(200);expect(m.upload.mock.calls[0][0]).toMatch(new RegExp('^private-test/tester/'+id+'/'));expect(m.upload.mock.calls[0][2].upsert).toBe(false);});
it('gera URL temporária privada sem cache público',async()=>{m.signed.mockResolvedValue({data:{signedUrl:'https://example.test/signed'},error:null});const r=await GET(new Request('https://example.test/api/evidence?caseId='+id+'&id='+id));expect(r.status).toBe(307);expect(r.headers.get('cache-control')).toBe('private, no-store');expect(m.signed).toHaveBeenCalledWith('private-test/tester/'+id+'/'+id,60);});
it('nega acesso sem autorização antes do storage',async()=>{m.access.mockResolvedValue(null);expect((await GET(new Request('https://example.test/api/evidence?caseId='+id+'&id='+id))).status).toBe(403);expect(m.admin).not.toHaveBeenCalled();});

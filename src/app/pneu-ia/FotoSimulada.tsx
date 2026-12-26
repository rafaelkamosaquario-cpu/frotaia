'use client';
/** Botão de foto da prévia: escolhe a imagem, mas a leitura é SIMULADA com dados de exemplo (nenhuma IA ligada ainda). */
export function FotoSimulada({label,onLido}:{label:string;onLido:(nomeArquivo:string)=>void}){
 return <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-[#176fa6] px-3 py-2 text-sm text-[#176fa6]">📷 {label}<input type="file" accept="image/*" capture="environment" className="hidden" onChange={e=>{const f=e.target.files?.[0];if(f){onLido(f.name);e.target.value='';}}}/></label>;
}
export function AvisoSimulacao({texto}:{texto:string}){
 return <p className="rounded-lg border border-amber-500 bg-amber-100 p-2 text-sm text-amber-900">Simulação: {texto} Confira e corrija antes de salvar.</p>;
}
/** Regra do Pneu IA: foto de documento do veículo e de CNH não é guardada (só os dados lidos). Foto de pneu fica registrada. */
export function AvisoFotoNaoGuardada(){return <p className="text-xs text-muted-foreground">A foto não é guardada: depois da leitura e da sua confirmação, ficam só os dados.</p>;}

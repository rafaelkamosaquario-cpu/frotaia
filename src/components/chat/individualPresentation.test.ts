import{describe,it,expect}from'vitest';import{presentation,calendarDay,settlementLabel}from'./individualPresentation';import{financialSummary,type OperationData}from'@/lib/individual/operation';
const base=():OperationData=>({company:'Teste',month:'2026-11',updatedAt:'2026-11-29',enabled:[],vehicle:null,summary:financialSummary([],[]),expenses:[{id:'1',date:'2026-11-10',amount:620,label:'Diesel',status:'settled'}],revenues:[{id:'1',date:'2026-11-11',amount:2800,label:'Receita',status:'pending'}],expenseCount:1,revenueCount:1,fuel:[{id:'1',date:'2026-11-10',liters:100,amount:620,km:130000}],analyses:[],alerts:[],documents:[],maintenance:[],tires:[]});
describe('Apresentação Individual',()=>{
it('não duplica combustível nas despesas nem confunde IDs entre tabelas',()=>{const v=presentation(base());expect(v.rows).toHaveLength(2);expect(new Set(v.rows.map(r=>r.key)).size).toBe(2);expect(v.weeks[1]).toEqual({revenue:2800,expense:620});expect(v.fuelAmount).toBe(620);expect(v.liters).toBe(100)});
it('marca listas incompletas e limite do combustível',()=>{const d=base();d.expenseCount=101;d.fuel=Array.from({length:100},()=>d.fuel[0]);const v=presentation(d);expect(v.complete).toBe(false);expect(v.fuelLimited).toBe(true)});
it('mantém precisão dos valores e litros',()=>{const d=base();d.fuel=[{...d.fuel[0],amount:.1,liters:.1},{...d.fuel[0],amount:.2,liters:.2}];expect(presentation(d).fuelAmount).toBe(.3);expect(presentation(d).liters).toBe(.3)});
it('usa horário de Brasília no calendário',()=>expect(calendarDay('2026-11-02T01:00:00Z')).toBe('2026-11-01'));
it('não transforma baixa desconhecida em paga',()=>{expect(settlementLabel('unknown')).toBe('Baixa não informada');expect(settlementLabel('pending',true)).toBe('Pendente')});
});

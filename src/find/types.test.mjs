// What a thing is still finds it after a creator gave it another name, and a part's own name finds the part.
import assert from 'node:assert/strict';
import test from 'node:test';
import { nearestOf } from '../check/wrong-form.mjs';
import { find } from './find.mjs';

const rack = { slots:{left:{admits:'body',posture:'sit'}, pod_10:{admits:'body',posture:'sit'}}, points:{cap:{}}, forms:{sit:{takes:{seat:{type:'slot'}}}}, text:{slot:'azure perch', alias:'cobalt perch', plug:'plug'}, card:{parts:[{at:'left',name:'slot',aka:['alias']},{at:'cap',name:'plug'}]} };
const kinds = {'x:rack': rack, 'x:stool': {}, 'x:hall': {card:{synonyms:['venue']}, text:{venue:'auditorium'}}};
const row = (id, kind, name, m, parent) => ({id, kind, name, m, scale:'thing', path:[parent || 'Orchard']});
const search = (arr, words, opts={}) => find(new Map(arr.map(r=>[r.id,r])),words,{metres:r=>r.m,kinds,parts:true,...opts});
const furniture = [row('a1','x:rack','north rack',10),row('a2','x:rack','south rack',1)];
test('type survives a new display name and restoring the name in a crowded index',()=>{
 const rows = Array.from({length:12},(_,i)=>row('m'+i,'x:stool','painted stool '+(1+i),5+i));
 for (const name of ['green stool 1','Blueberry','Blueberry Stool','Blueberry']) {
  const arr=[...rows,row('n','x:stool',name,1)];
  const result=search(arr,'stool');
  assert.equal(result.found.length,8);
  assert.equal(result.found[0].id,'n');
  assert.equal(search(arr,name).found[0].id,'n');
 }
});
test('type synonyms rank with named peers, precise destinations win',()=>{
 const rooms=[row('a1','x:hall','park auditorium',160,'park'),row('a2','x:hall','garden theatre',0,'woods'),row('a3','x:stool','park bench',1,'park auditorium')];
 const answer=search(rooms,'auditorium');
 assert.equal(answer.found[0].id,'a2');
 assert.equal(nearestOf(answer).id,'a2');
 assert.equal(search(rooms,'park auditorium').found[0].id,'a1');
 assert.equal(search(rooms,'bench in park auditorium').found[0].id,'a3');
 assert.equal(search([...rooms,row('a4','x:hall','Auditorium',20)],'auditorium').found[0].id,'a4');
});
test('part name alone retrieves same seat as explicit parent including occupation and act',()=>{
 const rows=[...furniture,{...row('person','x:body','Lee',1),scale:'soul',soul:'self',parent:'a2',slot:1}];
 const explicit=search(rows,'azure perch of the south rack',{self:'self'}).found[0];
 assert.equal(explicit.id,'a2/left');
 assert.equal(explicit.by,'you');
 assert.equal(explicit.state,'taken');
 for (const words of ['azure perch','cobalt perch']) {
  const {id,act,by}=search(rows,words,{self:'self'}).found[0] || {};
  assert.deepEqual([id,act,by],[explicit.id,explicit.act,'you']);
 }
});
test('numbered slot and contact point, exact and bounded',()=>{
 for (const [words,id] of [['pod 10','a2/pod_10'],['plug','a2/cap']]) {
  const {found,more}=search(furniture,words,{limit:1});
  assert.equal(found.length,1);
  assert.equal(found[0].id,id);
  assert.equal(more,1);
 }
});
test('no leakage beyond the supplied scope and no made-up part',()=>{
 assert.equal(search(furniture,'plug',{within:new Set(['a1'])}).found[0]?.id,'a1/cap');
 assert.equal(search(furniture,'plug',{in:'Wrong'}).found.length,0);
 assert.equal(search(furniture,'plug',{parts:false}).found.length,0);
 assert.equal(search(furniture,'plug',{parts:true,verb:'sit'}).found.length,0);
 assert.equal(search(furniture,'crimson perch').found.length,0);
 assert.equal(search(furniture,'pod 1').found.length,0);
 assert.equal(search(furniture,'plug',{self:'a2'}).found[0]?.id,'a1/cap');
});
test('whole names still take precedence over a part name, parents still returned first',()=>{
 assert.equal(search([...furniture,row('d','x:stool','plug',8)],'plug').found[0].id,'d');
 assert.equal(search(furniture,'rack').found[0].id,'a2');
 assert.equal(search(furniture,'plug of the north rack').found[0].id,'a1/cap');
});
test('index follows changes in available parents',()=>{
 assert.equal(search(furniture,'plug').found.length,2);
 assert.deepEqual(search([furniture[0]],'plug').found.map(r=>r.id),['a1/cap']);
 assert.equal(search([], 'plug').found.length,0);
});
test('a venue actually containing the actor wins an otherwise ambiguous type query',()=>{
 const halls=[{...row('a1','x:hall','garden theatre',2),scale:'building'},{...row('a2','x:hall','park auditorium',1),scale:'building'}];
 const floor={...row('floor','x:floor','floor 35',0),parent:'a1'};
 const body={...row('me','x:body','Lee',0),scale:'soul',soul:'self',parent:'floor'};
 const arr=[...halls,floor,body];
 for(const q of ['auditorium','hall']){
  const inside=search(arr,q,{self:'self'});
  assert.equal(inside.found[0]?.id,'a1');
  assert.equal(inside.tied,undefined);
  assert.equal(nearestOf(inside)?.id,'a1');
  assert.equal(nearestOf(search([...halls,floor,{...body,parent:null,up:[{id:'a1',name:'garden theatre'}]}],q,{self:'self'})),null);
  assert.equal(nearestOf(search([...halls,floor,{...body,parent:'me'}],q,{self:'self'})),null);
  assert.equal(nearestOf(search(arr,q,{self:'self',metres:r=>r===body?10:r.m})),null);
 }
 assert.equal(search(arr,'park auditorium',{self:'self'}).found[0]?.id,'a2');
 assert.equal(search([...arr,{...row('a3','x:hall','Auditorium',30),scale:'building'}],'auditorium',{self:'self'}).found[0]?.id,'a3');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {requiredQueueStatus} from '../server/ucm-required-queues.js';

const members=['6500','6510','6511'].map(queue=>({queue,logged_in:true}));
test('existing live logins verify all required queues without transitions',()=>{
  assert.equal(requiredQueueStatus(members).all_required_logged_in,true);
});
test('one logged-out required queue prevents full login even with other queues active',()=>{
  const result=requiredQueueStatus([...members.map(row=>({...row,logged_in:row.queue!=='6510'})),{queue:'600',logged_in:true}]);
  assert.equal(result.all_required_logged_in,false);
  assert.deepEqual(result.missing_queues,['6510']);
});
test('missing and unknown memberships remain unverified',()=>{
  const result=requiredQueueStatus([members[0],{queue:'6510',logged_in:null}]);
  assert.equal(result.all_required_logged_in,false);
  assert.deepEqual(result.unknown_queues,['6510','6511']);
  assert.deepEqual(result.missing_queues,[]);
});
test('stale snapshots cannot verify login or logout',()=>{
  const result=requiredQueueStatus(members,true);
  assert.equal(result.all_required_logged_in,false);
  assert.deepEqual(result.unknown_queues,['6500','6510','6511']);
});

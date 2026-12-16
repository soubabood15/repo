export const REQUIRED_QUEUES=Object.freeze(['6500','6510','6511']);

// Verify the current snapshot only; historical events cannot prove presence.
export function requiredQueueStatus(members=[],stale=false){
  const queues=REQUIRED_QUEUES.map(queue=>{
    const rows=members.filter(member=>String(member.queue)===queue);
    const logged_in=stale||!rows.length?null:rows.some(row=>row.logged_in===true)?true:rows.every(row=>row.logged_in===false)?false:null;
    return {queue,logged_in};
  });
  return {required_queues:queues,all_required_logged_in:queues.every(row=>row.logged_in===true),missing_queues:queues.filter(row=>row.logged_in===false).map(row=>row.queue),unknown_queues:queues.filter(row=>row.logged_in===null).map(row=>row.queue)};
}

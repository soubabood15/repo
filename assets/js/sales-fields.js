export const stages = ['New Lead','Contact Attempted','Contacted','Qualified','Needs Identified','Meeting Booked','Meeting Completed','Quotation Sent','Negotiation','Closed Won','Closed Lost','Future Follow-up'];
export const salesPhases = {
  outreach: stages.slice(0,3),
  discovery: stages.slice(3,6),
  proposal: stages.slice(6,9),
  outcomes: stages.slice(9)
};
export const metrics = ['attempts','answered','unanswered','conversations','decision_makers','leads','qualified','follow_ups','booked','completed','quotes','won','lost','revenue','pipeline','planned_hours','hours'];
export const quickCallOutcomes = ['answered','unanswered','not_interested','callback_requested','decision_maker'];
export const events = ['unanswered','answered','conversation','decision_maker','not_interested','callback_requested','follow_up','meeting_booked','meeting_completed','quotation','work_log'];
export const prospectCategories=['cafe','restaurant','retail','hotel','clinic','services','other'];
export const intelligence = ['objection','pricing','competitor','requirements','requested_product','weakness','development','improvement'];
export const periods = ['daily','weekly','monthly'];
export const fields = {
  companies: {locations:'textarea',logo:'url',industry:'text',contact:'text',phone:'text',email:'email',contract_start:'date',contract_end:'date',contracted_hours:'number',products:'textarea',notes:'textarea',duplicates:['contact','prospect','off']},
  tickets: {location:'text',prospect:'text',contact:'text',job_title:'text',phone:'text',email:'email',industry:'text',product:'text',channel:'text',result:'text',decision_maker:['unknown','yes','no'],requirements:'textarea',objections:'textarea',probability:'percent',expected_close:'date',next_action:'text',follow_up_at:'datetime-local',notes:'textarea',outcome_reason:'textarea'},
  activities: {event:[...events,'call_pending'],hours:'number',objections:'textarea',challenges:'textarea',next_day_action:'textarea',notes:'textarea'},
  tasks: {title:'text',due:'datetime-local',priority:['normal','high','urgent'],status:['open','done'],type:['follow_up','meeting'],notes:'textarea'},
  intelligence: {category:intelligence,title:'text',notes:'textarea'},
  targets: {period:periods,metric:metrics.filter(key=>!['pipeline','hours'].includes(key)),amount:'number'},
  reports: {period:periods,summary:'textarea',management_notes:'textarea',evaluation:'textarea',recommendations:'textarea',action_plan:'textarea',client_decisions:'textarea',market_observations:'textarea',competitor_feedback:'textarea',achievements:'textarea',business_opportunities:'textarea'}
};

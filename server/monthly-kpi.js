export function manualKpiFields(row, currentMonth) {
  const start = row.period_start;
  const [year, month] = start.slice(0,7).split('-').map(Number);
  const next = new Date(Date.UTC(year,month,1)).toISOString();
  const end = new Date(Date.UTC(year,month,0)).toISOString().slice(0,10);
  const {total_calls:offered,answered_calls:answered,handling_seconds:handling,response_seconds:response,productivity} = row;
  if (!Number.isSafeInteger(offered) || offered < 1 || !Number.isSafeInteger(answered) || answered < 0 || answered > offered
    || ![handling,response,productivity].every(value => Number.isFinite(value) && value >= 0)) return null;
  const handlingScore = handling <= 90 ? 100 : 90 / handling * 100;
  const responseScore = response <= 10 ? 100 : 10 / response * 100;
  const answerRate = answered / offered * 100;
  const productivityScore = Math.min(100,productivity);
  const base = productivityScore * 35 + (handlingScore + responseScore + answerRate) * 10;
  return {
    username:row.username, period_start:start, period_end:end,
    data_from:start+'T00:00:00.000Z', data_to:start.startsWith(currentMonth) ? new Date().toISOString() : new Date(Date.parse(next)-1).toISOString(),
    total_calls:offered, answered_calls:answered, abandoned_calls:offered-answered, abandoned_rate:(offered-answered)/offered*100,
    average_wait_seconds:response, average_talk_seconds:handling, quality_score:null, response_score:responseScore,
    handling_score:handlingScore, answer_rate_score:answerRate, productivity_score:productivityScore, kpi_score:base/65,
    active_days:0, main_queue:'Unknown', total_break_seconds:0, break_count:0,
    details:{productivity}
  };
}

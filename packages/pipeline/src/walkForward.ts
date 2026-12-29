export interface DatedPickRecord {
  seriesDate: string
  gameNumber: number
}

export function splitWalkForwardMonth<T extends DatedPickRecord>(records: readonly T[], month: string): { training: T[]; evaluation: T[] } {
  const monthStart = `${month}-01`
  const nextMonthStart = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 1)).toISOString().slice(0, 10)
  return {
    training: records.filter(record => record.seriesDate < monthStart),
    evaluation: records.filter(record => record.seriesDate >= monthStart
      && record.seriesDate < nextMonthStart
      && record.gameNumber >= 2),
  }
}
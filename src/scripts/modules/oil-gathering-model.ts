export interface OilGatheringConfiguration {
  prefix: string
  volume: string
  openingRear: string
  hydraulicLift: string
}

export const oilGatheringModel = (config: OilGatheringConfiguration): string | undefined => {
  if (!['АКН', 'МВ'].includes(config.prefix)) return
  if (!/^\d+(?:[.,]\d+)?$/.test(config.volume)) return
  if (config.prefix === 'АКН' && config.hydraulicLift === 'Имеется') return `АКНС-${config.volume}`
  return `${config.prefix}-${config.volume}${config.openingRear === 'Имеется' ? '-ОД' : ''}`
}

import { semitrailerModel } from '../src/scripts/modules/semitrailer-model.ts'
import { refuelerModel } from '../src/scripts/modules/refueler-model.ts'
import { oilGatheringModel } from '../src/scripts/modules/oil-gathering-model.ts'

export const initialName = (card, category) => {
  const selected = Object.fromEntries(
    card.briefCharacteristics.items.map((item) => [
      item.id,
      String(item.id === 'ssuHeight' ? `${card.availableSsuMm[0]} мм` : item.values[0]),
    ]),
  )
  const config = {
    prefix: category.modelPrefix,
    volume: String(card.volume),
    sections: String(card.sections ?? ''),
    openingRear: selected.openingRear ?? '',
    hydraulicLift: selected.hydraulicLift ?? '',
    uvtLocation: selected.uvtLocation ?? '',
    suspension: selected.suspension ?? '',
    axleCount: selected.axleCount ?? '',
    axle: selected.axles ?? selected.axle ?? '',
    ssuHeight: selected.ssuHeight ?? '',
    shape: selected.crossSection ?? selected.shape ?? '',
    insulated: selected.insulated ?? '',
  }
  return (
    oilGatheringModel(config) ??
    (['АЦН', 'АЦВ'].includes(config.prefix)
      ? `${config.prefix}-${config.volume}${config.insulated === 'Пенополиуретан 100 мм' ? 'Т' : ''}`
      : undefined) ??
    refuelerModel(config) ??
    semitrailerModel(config) ??
    `${category.modelPrefix}-${card.designation}`
  )
}

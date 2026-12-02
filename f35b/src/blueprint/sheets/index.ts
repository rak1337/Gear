// Every blueprint sheet, in drawing-set order.

import { designEngine } from '../../spec/design/engine';
import { designCore } from '../../spec/design/core';
import type { Sheet } from '../sheet';
import { gaSheet } from './ga';
import { fanAssembly, fanBlades, fanStructure, fanVanes } from './fan';
import { turboSheet } from './core';
import { burnerSheet } from './burner';
import { augSheet } from './aug';
import { liftDriveSheet, liftFanSheet, swivelSheet } from './lift';
import { designLift } from '../../spec/design/lift';

export function sheets(): Sheet[] {
  const e = designEngine(), c = designCore(e), L = designLift(e);
  return [gaSheet(e), fanAssembly(e.fan), fanBlades(e.fan), fanVanes(e.fan), fanStructure(e.fan), turboSheet(e, c, 'hpc', 13), burnerSheet(e, c, '7 of 13'), turboSheet(e, c, 'hpt', 13), turboSheet(e, c, 'lpt', 13), augSheet(e, c, '10 of 13'), swivelSheet(e, L, '11 of 13'), liftFanSheet(e, L, '12 of 13'), liftDriveSheet(e, L, '13 of 13')];
}

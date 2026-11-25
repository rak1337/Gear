// Every blueprint sheet, in drawing-set order.

import { designEngine } from '../../spec/design/engine';
import type { Sheet } from '../sheet';
import { gaSheet } from './ga';
import { fanAssembly, fanBlades, fanStructure, fanVanes } from './fan';

export function sheets(): Sheet[] {
  const e = designEngine();
  return [gaSheet(e), fanAssembly(e.fan), fanBlades(e.fan), fanVanes(e.fan), fanStructure(e.fan)];
}

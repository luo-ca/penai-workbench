import { useState } from 'react';
import { Drawer } from "../../ui";
import type { ResultRef, ResultScope } from '../../api/results';
import ResultsPanel from './ResultsPanel';

export default function ResultsDrawer({ open, scope, reference, onClose, onAsk }: { open: boolean; scope: ResultScope; reference?: ResultRef; onClose: () => void; onAsk?: (ref: ResultRef, title: string) => void }) {
  const [expanded, setExpanded] = useState(false);
  return <Drawer title="成果阅读" open={open} onOpenChange={(next) => { if (!next) onClose(); }} width={expanded ? '100vw' : 'min(100vw, 1000px)'} className="wb-results-drawer"
    footer={<button className="wb-text-button" onClick={() => setExpanded(!expanded)}>{expanded ? '收起宽度' : '展开阅读'}</button>}>
    <div className="p-0"><ResultsPanel key={JSON.stringify(scope)} scope={scope} initialReference={reference} onAsk={onAsk} visible={open} /></div>
  </Drawer>;
}

import * as store from '../store.js';
import { setArchived, archiveLabels } from '../core/archive.js';
import { toast } from './toast.js';

/** Archive / désarchive des notes ou des tâches : une seule action annulable, toast avec « Annuler ». */
export function archiveItems(kind, ids, on, { quiet = false } = {}) {
  let n = 0;
  const e = store.record(archiveLabels(kind, ids.length, on).action, st => { n = setArchived(kind === 'note' ? st.notes : st.tasks, ids, on); });
  if (!e || !n) return null;
  if (!quiet) toast.show(archiveLabels(kind, n, on).done, { undo: e });
  return e;
}

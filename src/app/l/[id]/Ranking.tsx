import { useMemo } from 'react';
import { Button } from './ui';
import { DragDropContext, Droppable, Draggable, type DropResult } from '@hello-pangea/dnd';

type Props = {
  cands: { id: string; title: string }[];
  order: string[];
  setOrder: React.Dispatch<React.SetStateAction<string[]>>;
  isHost: boolean;
  deleteCandidate: (id: string) => Promise<void>;
};

export function Ranking({ cands, order, setOrder, isHost, deleteCandidate }: Props) {
  function move(idx: number, dir: -1 | 1) {
    setOrder(() => {
      const next = order.slice();
      const j = idx + dir;
      if (j < 0 || j >= next.length) return order;
      [next[idx], next[j]] = [next[j], next[idx]];
      return next;
    });
  }

  function onDragEnd(result: DropResult) {
    const { source, destination } = result;
    if (!destination) return;
    if (source.index === destination.index) return;
    setOrder(() => {
      const next = order.slice();
      const [moved] = next.splice(source.index, 1);
      next.splice(destination.index, 0, moved);
      return next;
    });
  }

  const byId = useMemo(() => new Map(cands.map(c => [c.id, c])), [cands]);
  return (
    <DragDropContext onDragEnd={onDragEnd}>
      <Droppable droppableId="rankingList" direction="vertical">
        {(dropProvided) => (
          <ul ref={dropProvided.innerRef} {...dropProvided.droppableProps} className="space-y-1">
            {order.map((cid, idx) => {
              const c = byId.get(cid);
              if (!c) return null;
              return (
                <Draggable key={cid} draggableId={cid} index={idx}>
                  {(dragProvided, snapshot) => (
                    <li
                      ref={dragProvided.innerRef}
                      {...dragProvided.draggableProps}
                      {...dragProvided.dragHandleProps}
                      style={dragProvided.draggableProps.style}
                      className={`flex items-center gap-2 rounded border px-3 py-2 transition
                        ${snapshot.isDragging ? 'shadow-md ring-1 ring-black/10 bg-white/70 dark:bg-zinc-900/70' : ''}`}
                    >
                      <span className="px-1 text-gray-400 select-none" aria-hidden>
                        ≡
                      </span>
                      <span className="text-sm text-gray-300 w-8">#{idx + 1}</span>
                      <span className="flex-1">{c.title}</span>
                      <div className="flex gap-1">
                        <Button aria-label={`Move ${c.title} up`} disabled={idx === 0} onClick={() => move(idx, -1)}>↑</Button>
                        <Button aria-label={`Move ${c.title} down`} disabled={idx === order.length - 1} onClick={() => move(idx, +1)}>↓</Button>
                        {isHost && (
                          <Button onClick={() => deleteCandidate(cid)} title="Delete for everyone (host)">
                            🗑
                          </Button>
                        )}
                      </div>
                    </li>
                  )}
                </Draggable>
              );
            })}
            {dropProvided.placeholder}
          </ul>
        )}
      </Droppable>
    </DragDropContext>
  );
}

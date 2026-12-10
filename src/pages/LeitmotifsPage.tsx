import { Plus, Sparkles } from "lucide-react";
import { useState } from "react";
import { MotifCard } from "../components/EntityCards";
import type { Leitmotif, Soundtrack } from "../types";

interface LeitmotifsPageProps {
  soundtrack: Soundtrack;
  canEdit: boolean;
  onOpen: (item: Leitmotif) => void;
  onEdit: (item: Leitmotif) => void;
  onDelete: (id: string) => void;
  onAdd: () => void;
  onReorder: (orderedLeitmotifIds: string[]) => void;
}

export default function LeitmotifsPage({
  soundtrack,
  canEdit,
  onOpen,
  onEdit,
  onDelete,
  onAdd,
  onReorder,
}: LeitmotifsPageProps) {
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{ id: string; position: "before" | "after" } | null>(null);

  function dropMotif(event: React.DragEvent<HTMLElement>, targetId: string, position: "before" | "after") {
    event.preventDefault();
    event.stopPropagation();
    const sourceId = event.dataTransfer.getData("text/plain") || draggedId;
    if (!sourceId || sourceId === targetId) return;
    const orderedIds = soundtrack.leitmotifs.map((item) => item.id).filter((id) => id !== sourceId);
    const targetIndex = orderedIds.indexOf(targetId);
    if (!soundtrack.leitmotifs.some((item) => item.id === sourceId) || targetIndex < 0) return;
    orderedIds.splice(targetIndex + (position === "after" ? 1 : 0), 0, sourceId);
    onReorder(orderedIds);
    setDraggedId(null);
    setDropTarget(null);
  }
  if (soundtrack.leitmotifs.length === 0) {
    return (
      <div className="empty-state">
        <div className="empty-icon">
          <Sparkles size={22} />
        </div>
        <h3>Start with a first leitmotif</h3>
        <p>
          This is where the details and connections of your soundtrack will come
          together.
        </p>
        {canEdit && (
          <button className="button button-primary" onClick={onAdd}>
            <Plus size={16} /> Add leitmotif
          </button>
        )}
      </div>
    );
  }

  return (
    <>
      {soundtrack.leitmotifs.map((item) => (
        <MotifCard
          key={item.id}
          item={item}
          active={soundtrack}
          canEdit={canEdit}
          onOpen={() => onOpen(item)}
          onEdit={() => onEdit(item)}
          onDelete={() => onDelete(item.id)}
          canReorder={canEdit}
          isDragging={draggedId === item.id}
          isDropTarget={dropTarget?.id === item.id && draggedId !== item.id}
          onDragStart={(event) => {
            setDraggedId(item.id);
            event.dataTransfer.effectAllowed = "move";
            event.dataTransfer.setData("text/plain", item.id);
          }}
          onDragOver={(event) => {
            if (!canEdit) return;
            event.preventDefault();
            event.dataTransfer.dropEffect = "move";
            const bounds = event.currentTarget.getBoundingClientRect();
            setDropTarget({ id: item.id, position: event.clientY >= bounds.top + bounds.height / 2 ? "after" : "before" });
          }}
          onDrop={(event) => {
            const bounds = event.currentTarget.getBoundingClientRect();
            dropMotif(event, item.id, event.clientY >= bounds.top + bounds.height / 2 ? "after" : "before");
          }}
          onDragEnd={() => {
            setDraggedId(null);
            setDropTarget(null);
          }}
        />
      ))}
    </>
  );
}

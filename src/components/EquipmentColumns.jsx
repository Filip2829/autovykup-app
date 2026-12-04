import { useLayoutEffect, useRef } from "react";
import "./EquipmentColumns.css";

export default function EquipmentColumns({ as: Element = "div", className = "", children }) {
  const columnsRef = useRef(null);

  useLayoutEffect(() => {
    const columns = columnsRef.current;
    const groups = Array.from(columns.children);
    const rowHeight = 4;
    const gap = 14;
    function pack() {
      const spans = groups.map(group => Math.ceil((group.getBoundingClientRect().height + gap) / rowHeight));
      groups.forEach((group, index) => { group.style.gridRowEnd = `span ${spans[index]}`; });
      columns.dataset.packed = "true";
    }

    pack();
    const observer = new ResizeObserver(pack);
    for (const group of groups) observer.observe(group);
    return () => observer.disconnect();
  }, [children]);

  return <Element ref={columnsRef} className={`equipmentColumns ${className}`}>{children}</Element>;
}

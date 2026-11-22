import type { EdgeTypes, NodeTypes } from "@xyflow/react";
import { ComponentNode } from "./nodes/ComponentNode";
import { ZoneNode } from "./nodes/ZoneNode";
import { ConnectionEdge } from "./edges/ConnectionEdge";

// Defined once, outside any component, so React Flow does not re-create them on every render.
export const nodeTypes: NodeTypes = { component: ComponentNode, zone: ZoneNode };
export const edgeTypes: EdgeTypes = { connection: ConnectionEdge };

export type RecordName = "inputs" | "cheques";

export type InputKind = "Brand" | "Carrier" | "Shipping Line";
export type ManagedInput = { kind: InputKind; value: string };

export type ChequeDetails = {
  number: string;
  shippingLine: string;
  date: string;
  amount: number | null;
  submittedBy: string;
  recorded: boolean;
  notes: string;
};

export type ChequeRecord = ChequeDetails & { id: string; history: ChequeDetails[] };

export type WorkspaceRecord = {
  name: RecordName;
  revision: number;
  snapshot: ManagedInput[] | ChequeRecord[];
};

export type WorkspaceRecords = {
  loadRecord: (name: RecordName) => Promise<WorkspaceRecord>;
  saveRecord: (record: WorkspaceRecord) => Promise<WorkspaceRecord>;
  changePassword: (current: string, replacement: string) => Promise<void>;
};

export type BadgeTone = "green" | "yellow" | "red" | "gray" | "blue";

export const accountStatusTone: Record<string, BadgeTone> = {
  active: "green",
  frozen: "blue",
  closed: "gray",
};

export const transactionStatusTone: Record<string, BadgeTone> = {
  completed: "green",
  pending: "yellow",
  rejected: "red",
};

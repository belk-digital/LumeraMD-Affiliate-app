/** Who a bulk email can go to. Kept apart from the sending code so the admin page can import it. */
export const AUDIENCES = [
  { key: "reps", label: "Sales reps", about: "Approved affiliates. Suspended ones are left out." },
  { key: "members", label: "Active members", about: "Anyone whose membership is active now, free ones included. Reps with one are in it too." },
  { key: "customers", label: "All customers", about: "Everyone who signed up for a customer plan, including unpaid and cancelled." },
  { key: "everyone", label: "Everyone", about: "Sales reps plus everyone with any membership record." },
] as const;

export type Audience = (typeof AUDIENCES)[number]["key"];

import { z } from "zod";

export const portalAnswerSchema = z.object({
  assessmentQuestionId: z.string().min(1),
  value: z.union([
    z.string().max(50000),
    z.number(),
    z.boolean(),
    z.null(),
    z.array(z.string().max(500)).max(200),
  ]),
  isNotApplicable: z.boolean().default(false),
});

export const saveProgressSchema = z.object({
  answers: z.array(portalAnswerSchema).max(1000),
});

export type PortalAnswerInput = z.infer<typeof portalAnswerSchema>;
export type SaveProgressInput = z.infer<typeof saveProgressSchema>;

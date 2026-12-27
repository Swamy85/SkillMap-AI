import mongoose from "mongoose";

// Only descriptive metadata is stored for the uploaded resume. File bytes are
// never persisted; the file is processed in memory per request.
const fileMetadataSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 255 },
    size: { type: Number, required: true, min: 0 },
    mimeType: { type: String, default: "", maxlength: 120 },
    type: { type: String, default: "", maxlength: 12 }
  },
  { _id: false }
);

const roadmapSchema = new mongoose.Schema(
  {
    items: { type: [mongoose.Schema.Types.Mixed], default: [] },
    reason: { type: String, default: null },
    targetRole: { type: String, default: null },
    meta: { type: mongoose.Schema.Types.Mixed, default: null },
    stepCount: { type: Number, default: 0, min: 0 },
    // Step `order` values marked complete by the user. Roadmap regeneration
    // replaces the roadmap and resets this list.
    completedSteps: { type: [Number], default: [] },
    progressUpdatedAt: { type: Date, default: null },
    generatedAt: { type: Date, default: null }
  },
  { _id: false }
);

const analysisRecordSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    mode: { type: String, required: true, enum: ["resume", "job"] },
    file: { type: fileMetadataSchema, required: true },
    targetRole: { type: String, default: null, maxlength: 200 },
    skillCount: { type: Number, default: 0, min: 0 },
    analysis: { type: mongoose.Schema.Types.Mixed, required: true },
    roadmap: { type: roadmapSchema, default: undefined }
  },
  { timestamps: true, versionKey: false, minimize: false }
);

analysisRecordSchema.index({ user: 1, createdAt: -1 });

const Analysis = mongoose.models.Analysis || mongoose.model("Analysis", analysisRecordSchema);

export default Analysis;

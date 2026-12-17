import mongoose from "mongoose";
import { surveySnapshotSchema } from "../schemas/SurveySnapshotSchema";

const surveyVersionSchema = new mongoose.Schema({
    surveyId: { type: mongoose.Schema.Types.ObjectId, ref: "Survey", required: true, immutable: true },
    version: { type: Number, required: true, min: 1, validate: Number.isSafeInteger, immutable: true },
    publishedAt: { type: Date, required: true, immutable: true },
    snapshot: { type: surveySnapshotSchema, required: true, immutable: true },
}, { timestamps: { createdAt: true, updatedAt: false }, strict: "throw", autoCreate: false, autoIndex: false });

surveyVersionSchema.index({ surveyId: 1, version: 1 }, { unique: true });

// Published versions are inserted as snapshots. Draft edits belong on Survey.
function rejectVersionUpdate(): never {
    throw new Error("Published survey versions cannot be updated");
}

surveyVersionSchema.pre("save", function () {
    if (!this.isNew && this.isModified()) rejectVersionUpdate();
});
surveyVersionSchema.pre(
    ["updateOne", "updateMany", "findOneAndUpdate", "replaceOne", "findOneAndReplace"],
    rejectVersionUpdate,
);
surveyVersionSchema.pre("bulkWrite", function (operations) {
    if (operations.some(operation => "updateOne" in operation || "updateMany" in operation || "replaceOne" in operation)) {
        rejectVersionUpdate();
    }
});

export const SurveyVersion = mongoose.model("SurveyVersion", surveyVersionSchema);

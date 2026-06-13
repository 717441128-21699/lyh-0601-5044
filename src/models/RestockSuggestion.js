const mongoose = require('mongoose');

const RestockSuggestionSchema = new mongoose.Schema(
  {
    suggestionCode: {
      type: String,
      required: true,
      unique: true,
    },
    variety: {
      type: String,
      required: true,
    },
    grade: {
      type: String,
      required: true,
    },
    currentStock: {
      type: Number,
      required: true,
    },
    safetyStock: {
      type: Number,
      required: true,
    },
    suggestedQuantity: {
      type: Number,
      required: true,
    },
    reason: String,
    priority: {
      type: String,
      enum: ['high', 'medium', 'low'],
      default: 'medium',
    },
    status: {
      type: String,
      enum: ['pending', 'in_progress', 'completed', 'dismissed'],
      default: 'pending',
    },
    generatedAt: {
      type: Date,
      default: Date.now,
    },
    generatedBy: {
      type: mongoose.Schema.ObjectId,
      ref: 'User',
    },
    relatedSalesOrder: {
      type: mongoose.Schema.ObjectId,
      ref: 'SalesOrder',
    },
    handledBy: {
      type: mongoose.Schema.ObjectId,
      ref: 'User',
    },
    handledAt: Date,
    notes: String,
  },
  {
    timestamps: true,
  }
);

RestockSuggestionSchema.index({ status: 1, priority: -1 });
RestockSuggestionSchema.index({ variety: 1, grade: 1, status: 1 });

module.exports = mongoose.model('RestockSuggestion', RestockSuggestionSchema);

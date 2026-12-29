import { Schema, model, type HydratedDocument, type InferSchemaType } from "mongoose";
import { USER_STATUSES, type PublicUserDTO } from "@narayan-chat/shared";

const userSchema = new Schema(
  {
    username: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      minlength: 3,
      maxlength: 32
    },
    displayName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 64
    },
    email: {
      type: String,
      trim: true,
      lowercase: true,
      default: null
    },
    passwordHash: {
      type: String,
      required: true,
      select: false
    },
    avatar: {
      type: String,
      default: null
    },
    bio: {
      type: String,
      default: "",
      maxlength: 240
    },
    status: {
      type: String,
      enum: USER_STATUSES,
      default: "active"
    }
  },
  {
    collection: "users",
    timestamps: true
  }
);

userSchema.index({ email: 1 }, { unique: true, partialFilterExpression: { email: { $type: "string" } } });
userSchema.index({ displayName: 1 });

export type User = InferSchemaType<typeof userSchema>;
export type UserDocument = HydratedDocument<User>;

export const UserModel = model<User>("User", userSchema);

export function toPublicUserDTO(user: UserDocument): PublicUserDTO {
  return {
    id: user._id.toString(),
    username: user.username,
    displayName: user.displayName,
    email: user.email ?? null,
    avatar: user.avatar ?? null,
    bio: user.bio,
    status: user.status,
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString()
  };
}

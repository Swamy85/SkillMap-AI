import { z } from "zod";

const emailSchema = z
  .string({ required_error: "Email is required.", invalid_type_error: "Email is required." })
  .trim()
  .min(1, "Email is required.")
  .max(254, "Email is too long.")
  .email("Enter a valid email address.")
  .transform((value) => value.toLowerCase());

const nameSchema = z
  .string({ required_error: "Name is required.", invalid_type_error: "Name is required." })
  .trim()
  .min(2, "Name must be at least 2 characters.")
  .max(80, "Name must be at most 80 characters.");

const registerPasswordSchema = z
  .string({ required_error: "Password is required.", invalid_type_error: "Password is required." })
  .min(8, "Password must be at least 8 characters.")
  .max(72, "Password must be at most 72 characters.")
  .refine((value) => Buffer.byteLength(value, "utf8") <= 72, "Password must be at most 72 bytes.");

const loginPasswordSchema = z
  .string({ required_error: "Password is required.", invalid_type_error: "Password is required." })
  .min(1, "Password is required.")
  .max(200, "Password is too long.");

const currentPasswordSchema = z
  .string({
    required_error: "Current password is required.",
    invalid_type_error: "Current password is required."
  })
  .min(1, "Current password is required.")
  .max(200, "Current password is too long.");

export const registerSchema = z.object({
  name: nameSchema,
  email: emailSchema,
  password: registerPasswordSchema
});

export const loginSchema = z.object({
  email: emailSchema,
  password: loginPasswordSchema
});

export const updateProfileSchema = z.object({
  name: nameSchema
});

export const changePasswordSchema = z.object({
  currentPassword: currentPasswordSchema,
  newPassword: registerPasswordSchema
});

export const deleteAccountSchema = z.object({
  password: loginPasswordSchema
});

import { randomInt } from "crypto";
import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { emailOTP } from "better-auth/plugins";
import { nextCookies } from "better-auth/next-js";
import { prisma } from "@/lib/prisma";
import { sendOTPEmail } from "@/lib/email";
import { EmailLimitError } from "@/lib/mailer";

const OTP_LENGTH = 6;
export const OTP_EXPIRES_IN = 600;
const OTP_CHARSET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** randomInt cannot be predicted from earlier codes, which Math.random can. */
export function generateOTP(): string {
  return Array.from({ length: OTP_LENGTH }, () => OTP_CHARSET[randomInt(OTP_CHARSET.length)]).join("");
}

/** Better Auth only logs it when a code cannot be sent, and would tell people that it is on its way. */
const unsentCodes = new WeakMap<Request, unknown>();

export const auth = betterAuth({

  baseURL: process.env.BETTER_AUTH_URL ?? process.env.NEXT_PUBLIC_APP_URL ?? "https://meetlog--web.vercel.app",

  trustedOrigins: [
    "https://meetlog--web.vercel.app",
    "http://localhost:3000",
    ...(process.env.NEXT_PUBLIC_APP_URL ? [process.env.NEXT_PUBLIC_APP_URL] : []),
    ...(process.env.BETTER_AUTH_URL ? [process.env.BETTER_AUTH_URL] : []),
  ],

  secret: process.env.BETTER_AUTH_SECRET,

  database: prismaAdapter(prisma, {
    provider: "postgresql",
  }),

  emailAndPassword: {
    enabled: true,

    requireEmailVerification: true,
    minPasswordLength: 8,
  },

  emailVerification: {
    autoSignInAfterVerification: true,
  },

  socialProviders: {
    google: {
      clientId: process.env.GOOGLE_CLIENT_ID as string,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET as string,
    },
    github: {
      clientId: process.env.GITHUB_CLIENT_ID as string,
      clientSecret: process.env.GITHUB_CLIENT_SECRET as string,
    },
  },

  hooks: {
    after: createAuthMiddleware(async ({ path, request }) => {
      if (path !== "/email-otp/send-verification-otp" || !request || !unsentCodes.has(request)) return;
      const problem = unsentCodes.get(request);
      if (problem instanceof EmailLimitError) throw new APIError("TOO_MANY_REQUESTS", { message: problem.message });
      throw new APIError("SERVICE_UNAVAILABLE", { message: "The code could not be sent. Please try again in a few minutes." });
    }),
  },

  plugins: [
    emailOTP({

      overrideDefaultEmailVerification: true,

      otpLength: OTP_LENGTH,
      expiresIn: OTP_EXPIRES_IN,

      generateOTP,

      sendVerificationOnSignUp: true,

      allowedAttempts: 5,

      resendStrategy: "reuse",

      async sendVerificationOTP({ email, otp, type }, ctx) {
        const headers = ctx?.request?.headers ?? ctx?.headers;
        try {
          // The hosting service sets this header itself, so nobody can make one up
          await sendOTPEmail({ to: email, otp, type, ip: headers?.get("x-forwarded-for")?.split(",")[0].trim() });
        } catch (error) {
          if (ctx?.request) unsentCodes.set(ctx.request, error);
          throw error;
        }
      },
    }),

    nextCookies(),
  ],
});

export type Session = typeof auth.$Infer.Session;
export type User = typeof auth.$Infer.Session.user;

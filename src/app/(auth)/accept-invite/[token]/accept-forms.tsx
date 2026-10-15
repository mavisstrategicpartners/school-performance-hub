"use client";

import { useActionState } from "react";

import { FormMessage, SubmitButton } from "@/components/form-parts";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

import { acceptInviteAction, acceptInviteSignedInAction } from "../../actions";

export function NewAccountForm({ token, email }: { token: string; email: string }) {
  const [state, action] = useActionState(acceptInviteAction, undefined);
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="token" value={token} />
      <div className="flex flex-col gap-2">
        <Label htmlFor="email">Email</Label>
        <Input id="email" value={email} readOnly disabled />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="name">Your full name</Label>
        <Input id="name" name="name" autoComplete="name" required minLength={2} />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="password">Choose a password</Label>
        <Input
          id="password"
          name="password"
          type="password"
          minLength={10}
          autoComplete="new-password"
          required
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="confirm">Type it again</Label>
        <Input
          id="confirm"
          name="confirm"
          type="password"
          minLength={10}
          autoComplete="new-password"
          required
        />
      </div>
      <FormMessage state={state} />
      <SubmitButton>Create account and join</SubmitButton>
    </form>
  );
}

export function SignedInAcceptForm({ token }: { token: string }) {
  const [state, action] = useActionState(acceptInviteSignedInAction, undefined);
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="token" value={token} />
      <FormMessage state={state} />
      <SubmitButton>Accept invitation</SubmitButton>
    </form>
  );
}

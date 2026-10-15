import { SubmitButton } from "@/components/form-parts";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

import { logoutAction } from "../actions";

export const metadata = { title: "Sign out · School Performance Hub" };

// Sign-out is a POST (form + server action), never a GET link, so it can't be triggered by a
// prefetch or a link on another site.
export default function LogoutPage() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Sign out</CardTitle>
        <CardDescription>
          You will need to sign in again to use the app on this device.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form action={logoutAction}>
          <SubmitButton>Sign out</SubmitButton>
        </form>
      </CardContent>
    </Card>
  );
}

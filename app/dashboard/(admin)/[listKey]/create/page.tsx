import { CreatePage } from "@/features/dashboard/screens/CreatePage";
import { guardModelPage } from "@/features/dashboard/lib/modelAccess";

export default async function ModelCreatePage(props: React.ComponentProps<typeof CreatePage>) {
  await guardModelPage();
  return <CreatePage {...props} />;
}

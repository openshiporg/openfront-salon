import { ItemPage } from "@/features/dashboard/screens/ItemPage";
import { guardModelPage } from "@/features/dashboard/lib/modelAccess";

export default async function ModelItemPage(props: React.ComponentProps<typeof ItemPage>) {
  const { listKey, id } = (await props.params) as { listKey: string; id: string };
  await guardModelPage({ listKey, id });
  return <ItemPage {...props} />;
}

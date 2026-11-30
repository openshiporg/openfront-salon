import { ListPage } from "@/features/dashboard/screens/ListPage";
import { guardModelPage } from "@/features/dashboard/lib/modelAccess";

export default async function ModelListPage(props: React.ComponentProps<typeof ListPage>) {
  await guardModelPage();
  return <ListPage {...props} />;
}

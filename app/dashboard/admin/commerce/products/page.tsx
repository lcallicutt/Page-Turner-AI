import type { Metadata } from "next";

import { requireAdminPage } from "@/lib/commerce/admin";
import {
  formatDateTime,
  formatMinorAmount,
  listProductMappings,
} from "@/lib/commerce/admin-queries";
import { SyncProductButton } from "@/components/commerce/sync-product-button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export const metadata: Metadata = {
  title: "Commerce products",
};

export default async function CommerceProductsPage() {
  await requireAdminPage();
  const products = await listProductMappings();

  return (
    <Card>
      <CardHeader>
        <CardTitle asChild>
          <h2 className="text-lg">Product mappings</h2>
        </CardTitle>
        <CardDescription>
          A purchase is recognized ONLY by its provider product id — never by name, price, or
          URL. The price shown is a display snapshot; the charged amount always comes from the
          verified provider payload.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {products.length === 0 ? (
          <p className="text-muted-foreground text-sm">No product mappings exist yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-sm">
              <thead>
                <tr className="border-b text-left">
                  <th scope="col" className="py-2 pr-4 font-medium">
                    Internal key
                  </th>
                  <th scope="col" className="py-2 pr-4 font-medium">
                    Provider
                  </th>
                  <th scope="col" className="py-2 pr-4 font-medium">
                    Provider product id
                  </th>
                  <th scope="col" className="py-2 pr-4 font-medium">
                    Provider plan id
                  </th>
                  <th scope="col" className="py-2 pr-4 font-medium">
                    Grants
                  </th>
                  <th scope="col" className="py-2 pr-4 font-medium">
                    Price snapshot
                  </th>
                  <th scope="col" className="py-2 pr-4 font-medium">
                    Active
                  </th>
                  <th scope="col" className="py-2 pr-4 font-medium">
                    Last synced
                  </th>
                  <th scope="col" className="py-2 font-medium">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {products.map((product) => (
                  <tr key={product.id} className="border-b align-top last:border-0">
                    <td className="py-2 pr-4 font-medium">{product.internalKey}</td>
                    <td className="py-2 pr-4">{product.provider}</td>
                    <td className="py-2 pr-4 font-mono text-xs">{product.providerProductId}</td>
                    <td className="py-2 pr-4 font-mono text-xs">
                      {product.providerPlanId ?? "—"}
                    </td>
                    <td className="py-2 pr-4">{product.grantsEntitlementKey ?? "—"}</td>
                    <td className="py-2 pr-4">
                      {formatMinorAmount(product.amountMinor, product.currency)}
                    </td>
                    <td className="py-2 pr-4">{product.isActive ? "Yes" : "No"}</td>
                    <td className="py-2 pr-4">{formatDateTime(product.lastSyncedAt)}</td>
                    <td className="py-2">
                      <SyncProductButton internalKey={product.internalKey} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

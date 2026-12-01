import { notFound } from "next/navigation";
import { ProductSwitcher } from "panel-frame-ui";
import { PreviewClient } from "@/components/dashboard/preview-client";
import { SUITE_PRODUCTS, SUITE_PRODUCT_LINKS_DISABLED } from "@/lib/suite-products";

export const metadata = { title: "UI preview" };

export default function UiPreviewPage() {
  if (process.env.NODE_ENV !== "development") notFound();
  return (
    <PreviewClient
      productSwitcher={
        <ProductSwitcher
          currentProductId="jobatarium"
          disabled={SUITE_PRODUCT_LINKS_DISABLED}
          products={SUITE_PRODUCTS}
        />
      }
    />
  );
}

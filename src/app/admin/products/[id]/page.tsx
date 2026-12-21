import ProductEditor from "@/components/admin/ProductEditor";
export default function EditProduct({ params }: { params: { id: string } }) {
  return <ProductEditor key={params.id} id={params.id} />;
}

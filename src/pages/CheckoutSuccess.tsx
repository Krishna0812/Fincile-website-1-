import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";

const CheckoutSuccess = () => (
  <>
    <Navbar />
    <main className="mx-auto max-w-xl px-6 py-24 text-center">
      <h1 className="text-3xl font-semibold">Payment received</h1>
      <p className="mt-3 text-muted-foreground">
        Your plan activates in a minute. A receipt is on its way to your email.
      </p>
    </main>
    <Footer />
  </>
);

export default CheckoutSuccess;

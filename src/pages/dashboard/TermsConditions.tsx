import { ArrowLeft } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';

const sections = [
  {
    title: 'I. Drive Traffic',
    items: [
      '1.1) Reset requires a minimum deposit of $99',
      '1.2) Once all data traffic has been done, users should apply for a full withdrawal and receive the withdrawal amount before they can request to reset their account',
    ],
  },
  {
    title: 'II. Withdrawal',
    items: [
      '2.1) Please DO NOT use the same cryptocurrency address information to register multiple user accounts on the platform, if gets detected by the system the account will be frozen',
      '2.2) After completing all products, users may apply for a full withdrawal',
      '2.3) Withdrawal or refund is not available in the middle of the drive traffic process',
      '2.4) Users are required to submit withdrawal requests from the platform to receive payment',
      '2.5) The maximum withdrawal amount is $9999 for Normal, Silver, Gold & Platinum users and no maximum withdrawal amount for Diamond users',
      "2.6) Merchant's outstanding has to be paid back to the merchant on the given grace period. All legal fees are to be borne by the party who failed to repay the merchant. All funds in the account will be classified as unclaimed",
      '2.7) 10% crypto task will be deducted for every payment above $10,000.',
      "2.8) Personal multi-account Products will lead to the suspension of the merchant's store, affecting the merchant's credibility and the invalidation of products. The platform prohibits the same cryptocurrency address bound to multiple accounts, please DO NOT use individual multi-account, if the cryptocurrency address is bound to multiple accounts, it will cause all funds to freeze for up to 90 days or the account permanently blocked",
      '2.9) The platform is designed to prevent people from maliciously money laundering or cashing out a series of improper behavior',
      '3.0) Please bind your withdrawal information to the platform before submitting it for withdrawal. Before proceeding, the withdrawal clients must complete all of the Product submission requirements. During the working hours of the platform, you can withdraw your money through the "withdrawal" interface. Click the "Submit" button after entering the amount you want to withdraw and enter your withdrawal passcode to withdraw. The specific arrival time is subject to the cryptocurrency wallet',
      '3.1) Minimum Credit Score Requirement: To be eligible for fund withdrawals, customers must have a minimum credit score of 60% as determined by Tanknewmedia. The credit score will be evaluated based on Tanknewmedia chosen credit scoring model. Customers with credit scores below 60% will not be able to withdraw funds until their credit score meets or exceeds the required threshold. If have any questions do contact customer service for more inquiries.',
    ],
  },
  {
    title: 'III. Funds',
    items: [
      "3.1) All funds of the user will be safely kept in the user's account and can be requested to withdraw the total amount once products have been completed.",
      '3.2) To avoid any loss of funds, all funds will be processed by the system and not manually',
      '3.3) If there is any unexpected loss of funds, the platform will assume all responsibility',
      '3.4) Each account is required to complete all Products in the account and have at least $99 in funds to process any withdrawals',
      "3.5) Each Product comes from a different merchant. If you do not deposit within 30 minutes, you need to confirm the merchant's cryptocurrency address with customer service again before making a deposit",
      '3.5.1) To ensure that the deposit progress is made quickly, please make sure that the cryptocurrency address and the amount you are transferring are the same as provided. If you encounter any unsolvable problems during the deposit process, please contact the platform\'s customer service immediately. Due to a large amount of transactions, please make sure to confirm the deposit cryptocurrency address of this platform carefully before depositing. The platform occasionally changes the deposit cryptocurrency address',
      '3.6) If you have a negative amount in your account, you will need to deposit to your account before you can proceed to the next Product',
    ],
  },
  {
    title: 'IV. Account Security',
    items: [
      '4.1) Please do not disclose any passwords to others, if it causes any loss, the platform will not be responsible for any loss',
      '4.2) Users are not recommended to set their birthday password, ID card number, or cell phone number as withdrawal passcode or login password',
      '4.3) Login password or withdrawal passcode may be reset by contacting online customer service if forgotten',
      '4.4) User and Business Non-Disclosure Agreement',
      "4.4.1) The Products to be completed on this platform are real-time data from real users. Therefore, the users must ensure the tasks' confidentiality and platform",
      '4.5) Only one (1) account registration is allowed per mobile number',
      '4.6) Legal measures will be taken in the event of malicious misappropriation of an account',
    ],
  },
  {
    title: 'V. Products',
    items: [
      '5.1) Base profit without a Premium Combo per completed product set: Normal $4-$6 (30 products), Silver $10-$15 (35 products), and Gold $25-$30 (40 products).',
      '5.2) Base profit without a Premium Combo per completed product set: Platinum $35-$40 (45 products) and Diamond $45-$50 (50 products). Premium Combo profit is added to the regular product profit.',
      "5.3) Each completed product will have funds and rewards returned to the user's account on the spot",
      "5.4) The system will randomly assign Products to the user's account according to the total amount on the user's account",
      "5.5) Once the Product has been assigned to the user's account, users will have the chance to get higher price products which depending on the system cannot be canceled or skipped.",
      '5.5.1) All Products will be randomly assigned by the system. Once the Product is accepted and allocated by the system, no changes, cancellations, or abandoned data are strictly not allowed.',
      "5.6) To protect the user's benefits, the amount of Products will be increased according to the total account balance, and so will the earnings!",
      '5.7) If we receive the result of a complaint from a merchant that Products have not been completed after a long period, your account will be frozen',
      '5.8) Multiple products to be reset every 24 hours.',
    ],
  },
  {
    title: 'VI. Multiple Products',
    items: [
      '6.1) Multiple Products are made up of 0 to 5 products, the system will randomly assign multiple products, and the user has a higher chance to get 1 or 2 products in multiple Products',
      '6.2) Normal users will get 5% for each Product in the multiple Products. Silver users will get 7.5% for each Product in the multiple Products. Gold users will get 10.0% for each Product in the multiple Products.',
      '6.3) Platinum users get 12.5% for each Product in the multiple Products. Diamond users get 15.0% for each Product in the multiple Products.',
      '6.4) Once users receive multiple Products, funds will not be refunded to the account instantly and will be only returned to the account upon completion of each product in the combination.',
      "6.5) The system will randomly assign multiple Products to the user's account according to the total balance range on the user's account",
      "6.6) Once multiple Products are distributed to users, all orders couldn't be cancelled.",
      '6.7) For all membership levels, there will be the opportunity for multiple package products, with a maximum of 0 to 3 package products',
      '6.8) (SR) All levels of membership with a maximum recharge of $9999',
    ],
  },
  {
    title: 'VII. The deposit',
    items: [
      '7.1) The amount of deposit is the user\'s choice, we cannot decide the amount of deposit for the user, we suggest the user deposit according to their ability or after being familiar with the platform',
      '7.2) If a user needs to deposit due to multiple Products, we recommend that the user deposits according to the negative amount shown on the account',
      '7.3) Before making a deposit, the user must request and confirm cryptocurrency address details from the online customer service',
      '7.4) If the user deposits to the wrong cryptocurrency address, the platform will not be held responsible for any loss',
    ],
  },
  {
    title: 'VIII. Product Merchant',
    items: [
      "8.1) There are different products updated on the platform every minute, a product that does not drive traffic for a long period will cause data failure to be uploaded to the system. To protect the merchant's credibility, users must complete the product within 8 hours. Failure to do so may result in a complaint from the merchant and the order will be fined or frozen!",
      '8.2) The client will provide cryptocurrency address details for users to make deposits.',
    ],
  },
  {
    title: 'IX. Invitation',
    items: [
      '9.1) New users can only invite other users after 14 days of registration or after upgrading to Diamond Membership by using the Member ID',
      '9.2) If the account does not complete all the products, users will not be able to invite other users.',
      '9.3) Once the invitation code has been used, it takes 14 days to renew the Member ID',
      '9.4) The referrer will receive a 70% referral member.',
      '9.5) Platform users can become platform agents by referring new members and can get additional dynamic rewards. The reward is 70% of the daily profit of the direct first-level user',
    ],
  },
  {
    title: 'X. Operation time',
    items: [
      '10.1) Platform operating hours 10:00 to 22:59 (UTC -4 GMT)',
      '10.2) Online customer service operating hours 10:00 to 22:59 (UTC -4 GMT)',
      '10.3) Platform withdrawal time 10:00 to 22:59 (UTC -4 GMT)',
    ],
  },
];

export default function TermsConditions() {
  const navigate = useNavigate();

  return (
    <div className="space-y-6 animate-fade-in max-w-3xl mx-auto">
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="icon" onClick={() => navigate('/dashboard')}>
          <ArrowLeft className="h-5 w-5" />
        </Button>
        <h1 className="font-display text-2xl font-bold">Terms and Conditions</h1>
      </div>

      <div className="rounded-xl border bg-card p-4 sm:p-6 space-y-6">
        {sections.map((section) => (
          <div key={section.title}>
            <h2 className="font-display text-base font-bold text-primary mb-3">{section.title}</h2>
            <ul className="space-y-2">
              {section.items.map((item, i) => (
                <li key={i} className="text-sm text-foreground/80 leading-relaxed pl-2">
                  {item}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}

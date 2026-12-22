from collections import defaultdict

from wake.testing import *
from wake.testing.fuzzing import *

from pytypes.contracts.Vault import Vault
from pytypes.contracts.token.RewardToken import RewardToken


class VaultFuzzTest(FuzzTest):
    """Model-based fuzz test: every flow is mirrored in Python and compared in invariants."""

    vault: Vault
    asset: RewardToken
    eth: dict[Account, int]
    shares: dict[Account, int]

    def pre_sequence(self) -> None:
        owner = chain.accounts[0]
        self.asset = RewardToken.deploy(owner, from_=owner)
        self.vault = Vault.deploy(self.asset, owner, from_=owner)
        self.eth = defaultdict(int)
        self.shares = defaultdict(int)
        for account in chain.accounts[1:6]:
            self.asset.mint(account, 10**24, from_=owner)
            self.asset.approve(self.vault, 2**256 - 1, from_=account)

    @flow()
    def flow_deposit_eth(self) -> None:
        account = random_account(lower_bound=1, upper_bound=6)
        amount = random_int(1, 10**18)
        self.vault.depositEth(from_=account, value=amount)
        self.eth[account] += amount

    @flow()
    def flow_withdraw_eth(self) -> None:
        account = random_account(lower_bound=1, upper_bound=6)
        amount = random_int(0, 2 * 10**18, edge_values_prob=0.2)
        if amount > self.eth[account]:
            with must_revert(Vault.InsufficientBalance(amount, self.eth[account])):
                self.vault.withdrawEth(amount, from_=account)
        else:
            self.vault.withdrawEth(amount, from_=account)
            self.eth[account] -= amount

    @flow(weight=60)
    def flow_deposit(self) -> None:
        account = random_account(lower_bound=1, upper_bound=6)
        amount = random_int(1, 10**21)
        self.vault.deposit(amount, from_=account)
        self.shares[account] += amount

    @flow(weight=60)
    def flow_withdraw(self) -> None:
        account = random_account(lower_bound=1, upper_bound=6)
        amount = random_int(0, 10**21)
        if amount > self.shares[account]:
            with must_revert(Vault.InsufficientBalance(amount, self.shares[account])):
                self.vault.withdraw(amount, from_=account)
        else:
            self.vault.withdraw(amount, from_=account)
            self.shares[account] -= amount

    @invariant(period=10)
    def invariant_balances(self) -> None:
        for account in chain.accounts[1:6]:
            assert self.vault.ethBalance(account) == self.eth[account]
            assert self.vault.shares(account) == self.shares[account]
        assert self.vault.balance == sum(self.eth.values())
        assert self.vault.totalShares() == sum(self.shares.values())
        assert self.asset.balanceOf(self.vault) == self.vault.totalShares()


@chain.connect()
def test_vault_fuzz():
    VaultFuzzTest().run(sequences_count=30, flows_count=200)

from wake.testing import *

from pytypes.contracts.StakingVault import StakingVault
from pytypes.contracts.Vault import Vault
from pytypes.contracts.token.RewardToken import RewardToken


def deploy_vault(owner: Account) -> tuple[RewardToken, Vault]:
    asset = RewardToken.deploy(owner, from_=owner)
    vault = Vault.deploy(asset, owner, from_=owner)
    return asset, vault


@chain.connect()
def test_deposit_eth_credits_sender():
    owner, alice = chain.accounts[0], chain.accounts[1]
    _, vault = deploy_vault(owner)

    tx = vault.depositEth(from_=alice, value=10**18)

    assert vault.ethBalance(alice) == 10**18
    assert Vault.Deposited(alice.address, 10**18) in tx.events


@chain.connect()
def test_withdraw_eth_returns_funds():
    owner, alice = chain.accounts[0], chain.accounts[1]
    _, vault = deploy_vault(owner)
    vault.depositEth(from_=alice, value=10**18)

    before = alice.balance
    vault.withdrawEth(4 * 10**17, from_=alice)

    assert vault.ethBalance(alice) == 6 * 10**17
    assert alice.balance == before + 4 * 10**17


@chain.connect()
def test_withdraw_more_than_balance_reverts():
    owner, alice = chain.accounts[0], chain.accounts[1]
    _, vault = deploy_vault(owner)
    vault.depositEth(from_=alice, value=1)

    with must_revert(Vault.InsufficientBalance(2, 1)):
        vault.withdrawEth(2, from_=alice)


@chain.connect()
def test_shares_follow_token_deposits():
    owner, alice = chain.accounts[0], chain.accounts[1]
    asset, vault = deploy_vault(owner)
    asset.mint(alice, 1_000, from_=owner)
    asset.approve(vault, 1_000, from_=alice)

    vault.deposit(600, from_=alice)
    vault.withdraw(250, from_=alice)

    assert vault.shares(alice) == 350
    assert vault.totalShares() == 350
    assert asset.balanceOf(vault) == 350


@chain.connect()
def test_staking_vault_pays_rewards():
    owner, alice = chain.accounts[0], chain.accounts[1]
    asset = RewardToken.deploy(owner, from_=owner)
    vault = StakingVault.deploy(asset, owner, from_=owner)
    asset.mint(alice, 10**18, from_=owner)
    asset.approve(vault, 10**18, from_=alice)
    vault.deposit(10**18, from_=alice)

    chain.mine(lambda t: t + 3600)
    vault.claim(from_=alice)

    assert RewardToken(vault.rewardToken()).balanceOf(alice) > 0

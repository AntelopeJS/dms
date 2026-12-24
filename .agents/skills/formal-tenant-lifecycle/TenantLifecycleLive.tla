------------------------- MODULE TenantLifecycleLive -------------------------
(* The temporal form of TenantLifecycle.tla, run by Live.cfg outside the shared
   runner. *)
EXTENDS TenantLifecycle

FairSpec ==
  /\ Spec
  /\ \A a \in Attempts : WF_vars(AttemptStep(a))
  /\ \A o \in Owners : WF_vars(OwnerStep(o))
  /\ WF_vars(DeleterStep)

AdmittedOrClosed(a) == attempt[a] \in {"work", "finishRead", "finishCas", "releaseRead",
                                        "releaseCas", "done", "refused", "failed",
                                        "refusedClosed", "stopped"}

EventuallyQuiescent == <>Quiescent

ResumeAdmitsLive == \A a \in Attempts : owed[a] ~> AdmittedOrClosed(a)

==============================================================================

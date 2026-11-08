.PHONY: run test smoke estimate

run:
	cd backend && PYTHONPATH=src python3 -m labelvoice.server

test:
	PYTHONPATH=backend/src python3 -m unittest discover -s backend/tests -v
	python3 -m unittest discover -s scripts/finops -p 'test_*.py' -v

smoke:
	python3 scripts/smoke_local.py

estimate:
	python3 scripts/finops/estimate.py
